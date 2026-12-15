// Speaking Time front-end: matching, voice call (WebRTC), topics, optional camera, rating, report.
(() => {
  const $ = id => document.getElementById(id);
  const screens = ["home", "wait", "call", "rate"];
  const show = name => {
    for (const s of screens) $("s-" + s).hidden = s !== name;
    window.scrollTo(0, 0);
  };

  // ---------- helpers ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };
  let clientId = store.get("st.id", "") || store.get("hakee.id", "");
  if (!clientId) clientId = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
  store.set("st.id", clientId);

  let toastTimer;
  function toast(text, ms = 3500) {
    const t = $("toast");
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }
  const initial = name => (String(name || "?").trim()[0] || "?").toUpperCase();
  const fmt = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  // ---------- config ----------
  let config = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
  fetch("/api/config").then(r => r.json()).then(c => { config = c; }).catch(() => {});

  // ---------- socket ----------
  const socket = io();
  socket.on("online", ({ online }) => {
    $("online").textContent = online > 0 ? `${online} متصل الآن` : "";
  });
  socket.on("disconnect", () => {
    if (pc) { cleanupCall(); showRate("انقطع اتصالك بالموقع"); }
    toast("انقطع الاتصال بالموقع. نحاول نرجع...");
  });
  socket.on("banned", () => {
    stopMic(); show("home");
    $("home-err").textContent = "تم إيقافك مؤقتاً بسبب بلاغات. حاول بعد 24 ساعة.";
  });

  // ---------- audio level meters ----------
  let audioCtx = null, levelRAF = 0;
  const levels = []; // {analyser, buf, apply(level)}
  function ctx() {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  function watchLevel(stream, apply) {
    try {
      const an = ctx().createAnalyser(); an.fftSize = 512;
      ctx().createMediaStreamSource(stream).connect(an);
      const item = { an, buf: new Uint8Array(an.fftSize), apply };
      levels.push(item);
      if (!levelRAF) loop();
      return item;
    } catch { return null; }
  }
  function unwatch(item) { const i = levels.indexOf(item); if (i >= 0) levels.splice(i, 1); }
  function loop() {
    for (const l of levels) {
      l.an.getByteTimeDomainData(l.buf);
      let peak = 0;
      for (const v of l.buf) peak = Math.max(peak, Math.abs(v - 128));
      l.apply(Math.min(1, peak / 50));
    }
    levelRAF = requestAnimationFrame(loop);
  }

  // ---------- microphone ----------
  let localStream = null, micLevel = null;
  async function getMic() {
    if (localStream && localStream.getAudioTracks().some(t => t.readyState === "live")) return localStream;
    if (!window.isSecureContext || !navigator.mediaDevices) {
      throw new Error("https");
    }
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    micLevel = watchLevel(localStream, lvl => {
      const on = localStream && localStream.getAudioTracks()[0]?.enabled;
      const v = on ? lvl : 0;
      $("wait-meter").style.width = (v * 100) + "%";
      $("me-initial").style.setProperty("--lvl", v.toFixed(2));
    });
    return localStream;
  }
  function stopMic() {
    if (micLevel) { unwatch(micLevel); micLevel = null; }
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }

  // ---------- home ----------
  $("name").value = store.get("st.name", "") || store.get("hakee.name", "");
  $("join-form").addEventListener("submit", async e => {
    e.preventDefault();
    $("home-err").textContent = "";
    const name = $("name").value.trim();
    if (!name) return;
    store.set("st.name", name);
    try { await getMic(); }
    catch (err) {
      $("home-err").textContent = err.message === "https"
        ? "المايك ما يشتغل إلا على رابط يبدأ بـ https."
        : "ما قدرنا نستخدم المايك. اسمح للموقع باستخدامه من إعدادات المتصفح، وجرّب مرة ثانية.";
      return;
    }
    startSearch();
  });

  // ---------- waiting ----------
  const waitTips = [
    "جهّز تعريف قصير: Hi, I'm ... I'm from ... I'm learning English because ...",
    "لا تخاف من الأخطاء. الشخص الثاني يتعلم مثلك بالضبط.",
    "إذا ما فهمت قول: Sorry, can you say that again?",
    "إذا نسيت كلمة قول: How do you say ... in English?",
    "اسأل أسئلة تبدأ بـ What و Why و How عشان تطول المحادثة."
  ];
  let tipTimer = 0;
  function startSearch() {
    show("wait");
    let i = Math.floor(Math.random() * waitTips.length);
    $("wait-tip").textContent = waitTips[i];
    clearInterval(tipTimer);
    tipTimer = setInterval(() => { i = (i + 1) % waitTips.length; $("wait-tip").textContent = waitTips[i]; }, 7000);
    socket.emit("join", { name: store.get("st.name", "Guest"), clientId, blocked: store.get("st.blocked", []) });
  }
  function stopWaiting() { clearInterval(tipTimer); }
  $("cancel-wait").onclick = () => { socket.emit("cancel"); stopWaiting(); stopMic(); show("home"); };

  // ---------- call (WebRTC, "perfect negotiation") ----------
  let pc = null, polite = false, makingOffer = false, ignoreOffer = false, tracksAdded = false;
  let remoteStream = null, remoteLevel = null, camTrack = null, camSender = null;
  let callStart = 0, callSecs = 0, clockTimer = 0, partnerName = "", restarted = false;

  socket.on("matched", ({ partner, polite: isPolite, topic }) => {
    stopWaiting();
    partnerName = partner.name;
    polite = isPolite;
    $("p-name").textContent = partner.name;
    $("p-initial").textContent = initial(partner.name);
    $("me-initial").textContent = initial(store.get("st.name", "?"));
    $("p-rating").textContent = partner.rating ? `★ ${partner.rating}` : "";
    $("tile-partner").classList.remove("has-video");
    $("tile-me").classList.remove("has-video");
    setTopic(topic, false);
    setStatus("جاري الاتصال...");
    setMuted(false);
    show("call");
    startClock();
    createPeer();
  });

  function setStatus(text, ok) { const s = $("call-status"); s.textContent = text; s.classList.toggle("ok", !!ok); }

  function addMicTracks() {
    if (tracksAdded || !pc || !localStream) return;
    tracksAdded = true;
    localStream.getAudioTracks().forEach(t => pc.addTrack(t, localStream));
  }

  function createPeer() {
    restarted = false; tracksAdded = false;
    pc = new RTCPeerConnection({ iceServers: config.iceServers });
    remoteStream = new MediaStream();
    $("remote-audio").srcObject = remoteStream;
    $("remote-video").srcObject = remoteStream;
    // One side starts; the other adds its mic when the first offer arrives (avoids both offering at once).
    if (!polite) addMicTracks();

    pc.ontrack = ({ track }) => {
      remoteStream.addTrack(track);
      $("remote-audio").play().catch(() => {});
      if (track.kind === "audio" && !remoteLevel) {
        remoteLevel = watchLevel(new MediaStream([track]), lvl => {
          $("p-initial").style.setProperty("--lvl", lvl.toFixed(2));
        });
      }
      if (track.kind === "video") {
        $("remote-video").play().catch(() => {});
        track.onunmute = () => showPartnerVideo(true);
      }
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) socket.emit("signal", { candidate }); };
    pc.onnegotiationneeded = async () => {
      try {
        makingOffer = true;
        await pc.setLocalDescription();
        socket.emit("signal", { description: pc.localDescription });
      } catch (e) { console.error(e); }
      finally { makingOffer = false; }
    };
    pc.onconnectionstatechange = () => {
      if (!pc) return;
      const st = pc.connectionState;
      if (st === "connected") setStatus("متصلين. ابدأ الكلام!", true);
      else if (st === "disconnected") setStatus("الاتصال ضعيف... انتظر شوي");
      else if (st === "failed") {
        if (!restarted) { restarted = true; setStatus("نحاول نعيد الاتصال..."); pc.restartIce(); }
        else setStatus("تعذّر الاتصال. اضغط «تخطي» عشان نوصلك بشخص ثاني.");
      }
    };
  }

  socket.on("signal", async ({ description, candidate }) => {
    if (!pc) return;
    try {
      if (description) {
        const collision = description.type === "offer" && (makingOffer || pc.signalingState !== "stable");
        ignoreOffer = !polite && collision;
        if (ignoreOffer) return;
        await pc.setRemoteDescription(description);
        if (description.type === "offer") {
          addMicTracks();
          await pc.setLocalDescription();
          socket.emit("signal", { description: pc.localDescription });
        }
      } else if (candidate) {
        try { await pc.addIceCandidate(candidate); }
        catch (e) { if (!ignoreOffer) console.warn(e); }
      }
    } catch (e) { console.error(e); }
  });

  // timer ring: one full lap every 5 minutes
  const RING = 339.3, LAP = 300;
  function startClock() {
    callStart = Date.now(); callSecs = 0;
    clearInterval(clockTimer);
    const draw = () => {
      callSecs = Math.floor((Date.now() - callStart) / 1000);
      $("timer").textContent = fmt(callSecs);
      const frac = (callSecs % LAP) / LAP || (callSecs ? 1 : 0);
      $("ring-prog").style.strokeDashoffset = (RING * (1 - frac)).toFixed(1);
    };
    draw(); clockTimer = setInterval(draw, 1000);
  }
  function callLength() {
    const s = callSecs;
    if (s < 60) return `${s} ثانية`;
    return `${Math.floor(s / 60)} دقيقة و ${s % 60} ثانية`;
  }

  function cleanupCall() {
    clearInterval(clockTimer);
    stopCamera(false);
    if (remoteLevel) { unwatch(remoteLevel); remoteLevel = null; }
    if (pc) { pc.ontrack = pc.onicecandidate = pc.onnegotiationneeded = pc.onconnectionstatechange = null; pc.close(); }
    pc = null; remoteStream = null;
    $("remote-audio").srcObject = null; $("remote-video").srcObject = null;
    $("tile-partner").classList.remove("has-video");
    $("m-report").hidden = true;
  }

  // ---------- topics ----------
  function setTopic(text, flash = true) {
    $("topic").textContent = text;
    if (flash) { const c = $("topic").parentElement; c.classList.remove("flash"); void c.offsetWidth; c.classList.add("flash"); }
  }
  $("new-topic").onclick = () => socket.emit("new-topic");
  socket.on("topic", ({ topic, by }) => {
    setTopic(topic);
    if (by === "partner") toast(`${partnerName} اختار موضوع جديد`);
  });

  // ---------- mute ----------
  function setMuted(m) {
    const t = localStream?.getAudioTracks()[0];
    if (t) t.enabled = !m;
    $("mute").setAttribute("aria-pressed", String(m));
    $("mute").lastElementChild.textContent = m ? "مكتوم" : "كتم";
    $("me-muted").hidden = !m;
  }
  $("mute").onclick = () => setMuted($("mute").getAttribute("aria-pressed") !== "true");

  // ---------- camera: each person decides for themselves ----------
  $("cam").onclick = () => { camTrack ? stopCamera(true) : startCamera(); };
  async function startCamera() {
    if (!pc || camTrack) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
      if (!pc) { s.getTracks().forEach(t => t.stop()); return; }
      camTrack = s.getVideoTracks()[0];
      $("local-video").srcObject = new MediaStream([camTrack]);
      $("tile-me").classList.add("has-video");
      camSender = pc.addTrack(camTrack, localStream);
      $("cam").setAttribute("aria-pressed", "true");
      $("cam").lastElementChild.textContent = "أطفئ الكاميرا";
      socket.emit("video-state", { on: true });
    } catch {
      toast("ما قدرنا نشغّل الكاميرا. تأكد إنها مو مستخدمة في برنامج ثاني.");
    }
  }
  function stopCamera(notify) {
    if (camTrack) camTrack.stop();
    if (pc && camSender) { try { pc.removeTrack(camSender); } catch {} }
    camTrack = null; camSender = null;
    $("local-video").srcObject = null;
    $("tile-me").classList.remove("has-video");
    $("cam").setAttribute("aria-pressed", "false");
    $("cam").lastElementChild.textContent = "الكاميرا";
    if (notify) socket.emit("video-state", { on: false });
  }
  function showPartnerVideo(on) {
    $("tile-partner").classList.toggle("has-video", on);
    if (on) $("remote-video").play().catch(() => {});
  }
  socket.on("video-state", ({ on }) => {
    if (on) { showPartnerVideo(true); toast(`${partnerName} شغّل الكاميرا`); }
    else {
      showPartnerVideo(false);
      if (remoteStream) remoteStream.getVideoTracks().forEach(t => remoteStream.removeTrack(t));
    }
  });

  // ---------- leave ----------
  $("end").onclick = () => { socket.emit("leave", { reason: "end" }); cleanupCall(); showRate(); };
  $("skip").onclick = () => { socket.emit("leave", { reason: "skip" }); cleanupCall(); toast("نبحث لك عن شريك جديد..."); startSearch(); };
  socket.on("partner-left", ({ reason }) => {
    cleanupCall();
    showRate(reason === "skip" ? `${partnerName} انتقل لمحادثة ثانية.` : `${partnerName} أنهى المكالمة.`);
  });

  // ---------- report ----------
  const reasons = ["كلام مسيء أو غير محترم", "محتوى غير لائق", "ما يتكلم إنجليزي أبداً", "إزعاج أو سبام", "شيء ثاني"];
  $("reasons").innerHTML = reasons.map((r, i) =>
    `<label><input type="radio" name="reason" value="${i}"> <span>${r}</span></label>`).join("");
  $("reasons").addEventListener("change", () => { $("report-send").disabled = false; });
  $("report").onclick = () => {
    $("report-send").disabled = true;
    document.querySelectorAll('[name="reason"]').forEach(r => { r.checked = false; });
    $("m-report").hidden = false;
  };
  $("report-cancel").onclick = () => { $("m-report").hidden = true; };
  $("report-send").onclick = () => {
    const pick = document.querySelector('[name="reason"]:checked');
    socket.emit("report", { reason: pick ? reasons[pick.value] : "" });
    cleanupCall();
    showRate("وصلنا بلاغك، وما راح يتوصل معك هذا الشخص مرة ثانية.", true);
  };
  socket.on("blocked-id", ({ id }) => {
    const list = store.get("st.blocked", []);
    if (id && !list.includes(id)) { list.push(id); store.set("st.blocked", list.slice(-200)); }
  });

  // ---------- rating ----------
  function showRate(sub, reported) {
    $("done-time").textContent = fmt(callSecs);
    $("rate-title").textContent = reported ? "تم الإبلاغ" : "انتهت المكالمة";
    $("rate-sub").textContent = (sub ? sub + " " : "") + "تكلمتوا " + callLength() + ".";
    $("rate-thanks").hidden = true;
    $("rate-box").hidden = !!reported;
    $("rate-stars").innerHTML = [1, 2, 3, 4, 5].map(n =>
      `<button type="button" data-n="${n}" aria-label="${n} من 5">★</button>`).join("");
    show("rate");
  }
  $("rate-stars").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const n = +b.dataset.n;
    [...$("rate-stars").children].forEach(x => { x.classList.toggle("on", +x.dataset.n <= n); x.disabled = true; });
    socket.emit("rate", { stars: n });
    $("rate-thanks").hidden = false;
  });
  $("again").onclick = async () => {
    try { await getMic(); startSearch(); }
    catch { show("home"); $("home-err").textContent = "ما قدرنا نستخدم المايك."; }
  };
  $("home-btn").onclick = () => { stopMic(); show("home"); };
})();
