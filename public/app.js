// Speaking Time front-end: matching, voice call (WebRTC), topics, optional camera, rating, report.
// Two languages: English (default) and Arabic.
(() => {
  const $ = id => document.getElementById(id);
  const screens = ["home", "wait", "call", "rate"];
  let current = "home";
  const show = name => {
    current = name;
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

  // ---------- languages ----------
  const T = {
    en: {
      title: "Speaking Time | Practice English with real people",
      h1: "Speak English with someone learning like you",
      sub: "A voice call with a random person. Free, no sign-up.",
      nameLabel: "Your name",
      iAm: "I am",
      man: "A man",
      woman: "A woman",
      talkWith: "Talk with",
      anyone: "Anyone",
      sameOnly: "Same gender only",
      sameWait: "You chose same gender only, so finding a partner may take a little longer.",
      pickGender: "Please choose: a man or a woman.",
      namePh: "e.g. Mohammed",
      agree: "I'm 18 or older, and I'll be respectful.",
      start: "Start a call",
      followX: "Follow us on X",
      searching: "Finding you a partner...",
      waitSub: "Stay on this page. We'll connect you as soon as someone joins.",
      mic: "Mic",
      cancel: "Cancel",
      connecting: "Connecting...",
      connected: "Connected. Start talking",
      weak: "Weak connection... please wait",
      retrying: "Trying to reconnect...",
      failed: "Couldn't connect. Tap \"Next\" to meet someone else.",
      newTopic: "Another question",
      mute: "Mute", muted: "Muted",
      camera: "Camera", cameraOff: "Stop camera",
      next: "Next",
      end: "End",
      reportLink: "Report this person",
      callEnded: "Call ended",
      reported: "Reported",
      duration: "Call length",
      howWas: "How was the call?",
      ratingGroup: "Rating",
      rateN: "{n} of 5",
      thanks: "Thanks for your rating",
      newCall: "New call",
      home: "Home",
      reportTitle: "Report your partner",
      reportSub: "We'll end the call, and you won't be matched with this person again.",
      reportSend: "Send report",
      reasons: ["Rude or disrespectful", "Inappropriate content", "Doesn't speak English at all", "Spam or annoying", "Something else"],
      online: "{n} online now",
      socketLost: "Lost connection to the site. Reconnecting...",
      socketLostCall: "Lost connection to the site. Your call continues.",
      socketBack: "Connected again.",
      banned: "You're paused for 24 hours because of reports.",
      micHttps: "The mic only works on a link that starts with https.",
      micDenied: "We couldn't use your mic. Allow mic access in your browser settings, then try again.",
      micFail: "We couldn't use your mic.",
      partnerTopic: "{name} picked a new question",
      searchingNew: "Finding you a new partner...",
      camOn: "{name} turned on their camera",
      camFail: "Couldn't start your camera. Make sure no other app is using it.",
      partnerSkipped: "{name} moved on to another call.",
      partnerEnded: "{name} ended the call.",
      partnerLost: "{name} lost connection.",
      reportedSub: "We got your report. You won't be matched with this person again.",
      lostSite: "You lost connection to the site.",
      langBtn: "العربية",
      tips: [
        "Get a short intro ready: Hi, I'm ... I'm from ... I'm learning English because ...",
        "Don't worry about mistakes. Your partner is learning too.",
        "Didn't understand? Say: Sorry, can you say that again?",
        "Forgot a word? Say: How do you say ... in English?",
        "Ask questions that start with What, Why and How to keep the talk going."
      ]
    },
    ar: {
      title: "Speaking Time | تكلّم إنجليزي مع ناس حقيقيين",
      h1: "تكلّم إنجليزي مع شخص يتعلم مثلك",
      sub: "مكالمة صوتية مع شخص عشوائي. مجانية، وبدون تسجيل.",
      nameLabel: "اسمك",
      iAm: "أنا",
      man: "رجل",
      woman: "امرأة",
      talkWith: "أتكلم مع",
      anyone: "أي أحد",
      sameOnly: "نفس الجنس فقط",
      sameWait: "اخترت نفس الجنس فقط، فممكن يطول البحث عن شريك شوي.",
      pickGender: "اختر: رجل أو امرأة.",
      namePh: "مثلاً: Mohammed",
      agree: "عمري 18 أو أكثر، وألتزم بالاحترام.",
      start: "ابدأ محادثة",
      followX: "تابعونا على منصة إكس",
      searching: "نبحث لك عن شريك...",
      waitSub: "خلك في الصفحة. أول ما يدخل أحد نوصلك فيه.",
      mic: "المايك",
      cancel: "إلغاء",
      connecting: "جاري الاتصال...",
      connected: "متصلين. ابدأ الكلام",
      weak: "الاتصال ضعيف... انتظر شوي",
      retrying: "نحاول نعيد الاتصال...",
      failed: "تعذّر الاتصال. اضغط «التالي» عشان نوصلك بشخص ثاني.",
      newTopic: "سؤال ثاني",
      mute: "كتم", muted: "مكتوم",
      camera: "الكاميرا", cameraOff: "أطفئ الكاميرا",
      next: "التالي",
      end: "إنهاء",
      reportLink: "إبلاغ عن هذا الشخص",
      callEnded: "انتهت المكالمة",
      reported: "تم الإبلاغ",
      duration: "مدة المحادثة",
      howWas: "كيف كانت المحادثة؟",
      ratingGroup: "التقييم",
      rateN: "{n} من 5",
      thanks: "شكراً على تقييمك",
      newCall: "محادثة جديدة",
      home: "الرئيسية",
      reportTitle: "إبلاغ عن الشريك",
      reportSub: "بننهي المكالمة، وما راح يتوصل معك هذا الشخص مرة ثانية.",
      reportSend: "إرسال البلاغ",
      reasons: ["كلام مسيء أو غير محترم", "محتوى غير لائق", "ما يتكلم إنجليزي أبداً", "إزعاج أو سبام", "شيء ثاني"],
      online: "{n} متصل الآن",
      socketLost: "انقطع الاتصال بالموقع. نحاول نرجع...",
      socketLostCall: "انقطع الاتصال بالموقع، والمكالمة مستمرة.",
      socketBack: "رجع الاتصال.",
      banned: "تم إيقافك مؤقتاً بسبب بلاغات. حاول بعد 24 ساعة.",
      micHttps: "المايك ما يشتغل إلا على رابط يبدأ بـ https.",
      micDenied: "ما قدرنا نستخدم المايك. اسمح للموقع باستخدامه من إعدادات المتصفح، وجرّب مرة ثانية.",
      micFail: "ما قدرنا نستخدم المايك.",
      partnerTopic: "{name} اختار موضوع جديد",
      searchingNew: "نبحث لك عن شريك جديد...",
      camOn: "{name} شغّل الكاميرا",
      camFail: "ما قدرنا نشغّل الكاميرا. تأكد إنها مو مستخدمة في برنامج ثاني.",
      partnerSkipped: "{name} انتقل لمحادثة ثانية.",
      partnerEnded: "{name} أنهى المكالمة.",
      partnerLost: "انقطع الاتصال عند {name}.",
      reportedSub: "وصلنا بلاغك، وما راح يتوصل معك هذا الشخص مرة ثانية.",
      lostSite: "انقطع اتصالك بالموقع.",
      langBtn: "English",
      tips: [
        "جهّز تعريف قصير: Hi, I'm ... I'm from ... I'm learning English because ...",
        "لا تخاف من الأخطاء. الشخص الثاني يتعلم مثلك بالضبط.",
        "إذا ما فهمت قول: Sorry, can you say that again?",
        "إذا نسيت كلمة قول: How do you say ... in English?",
        "اسأل أسئلة تبدأ بـ What و Why و How عشان تطول المحادثة."
      ]
    }
  };
  let lang = document.documentElement.lang === "ar" ? "ar" : "en";
  const t = (key, vars) => {
    let s = T[lang][key] ?? T.en[key] ?? key;
    if (vars && typeof s === "string") for (const k in vars) s = s.replace("{" + k + "}", vars[k]);
    return s;
  };
  // remembers the last text of things that change while you use the site, so switching language redraws them
  const live = {};
  function setText(id, key, vars) { live[id] = { key, vars }; $(id).textContent = t(key, vars); }

  function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = t("title");
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    document.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    $("lang-btn").textContent = t("langBtn");
    $("lang-btn").lang = lang === "ar" ? "en" : "ar";
    for (const id in live) { const l = live[id]; if ($(id)) $(id).textContent = t(l.key, l.vars); }
    drawReasons();
    drawMute(); drawCam();
    [...$("rate-stars").children].forEach(b => b.setAttribute("aria-label", t("rateN", { n: b.dataset.n })));
    if (current === "wait") $("wait-tip").textContent = t("tips")[tipIndex];
    if (lastOnline !== null) $("online").textContent = lastOnline > 0 ? t("online", { n: lastOnline }) : "";
  }
  $("lang-btn").onclick = () => {
    lang = lang === "ar" ? "en" : "ar";
    try { localStorage.setItem("st.lang", lang); } catch {}
    applyLang();
  };

  let toastTimer;
  function toast(text, ms = 3500) {
    const el = $("toast");
    el.textContent = text; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }
  const initial = name => (String(name || "?").trim()[0] || "?").toUpperCase();
  const fmt = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  // ---------- config ----------
  let config = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
  fetch("/api/config").then(r => r.json()).then(c => { config = c; }).catch(() => {});

  // ---------- socket ----------
  const socket = io();
  let lastOnline = null, wasConnected = false, currentRoom = null;
  socket.on("online", ({ online }) => {
    lastOnline = online;
    $("online").textContent = online > 0 ? t("online", { n: online }) : "";
  });
  socket.on("connect", () => {
    if (!wasConnected) { wasConnected = true; return; }
    // we came back after a drop
    if (pc && currentRoom) {
      socket.emit("resume", { room: currentRoom, ...profile() });
      toast(t("socketBack"));
    } else if (current === "wait") {
      joinQueue();
    }
  });
  socket.on("disconnect", () => {
    // a call keeps going: the voice doesn't pass through the server
    toast(pc ? t("socketLostCall") : t("socketLost"));
  });
  socket.on("banned", () => {
    stopMic(); show("home");
    setText("home-err", "banned");
  });

  // ---------- audio level meters ----------
  let audioCtx = null, levelRAF = 0;
  const levels = [];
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
    if (localStream && localStream.getAudioTracks().some(tr => tr.readyState === "live")) return localStream;
    if (!window.isSecureContext || !navigator.mediaDevices) throw new Error("https");
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    micLevel = watchLevel(localStream, lvl => {
      const on = localStream && localStream.getAudioTracks()[0]?.enabled;
      $("wait-meter").style.width = ((on ? lvl : 0) * 100) + "%";
    });
    return localStream;
  }
  function stopMic() {
    if (micLevel) { unwatch(micLevel); micLevel = null; }
    if (localStream) localStream.getTracks().forEach(tr => tr.stop());
    localStream = null;
  }

  // ---------- home ----------
  $("name").value = store.get("st.name", "") || store.get("hakee.name", "");
  const savedGender = store.get("st.gender", ""), savedPref = store.get("st.pref", "any");
  document.querySelectorAll('[name="gender"]').forEach(r => { r.checked = r.value === savedGender; });
  document.querySelectorAll('[name="pref"]').forEach(r => { r.checked = r.value === savedPref; });
  const picked = name => document.querySelector(`[name="${name}"]:checked`)?.value || "";
  const profile = () => ({
    name: store.get("st.name", "Guest"), clientId, blocked: store.get("st.blocked", []),
    gender: store.get("st.gender", ""), pref: store.get("st.pref", "any")
  });
  $("join-form").addEventListener("submit", async e => {
    e.preventDefault();
    setText("home-err", "");
    const name = $("name").value.trim();
    if (!name) return;
    const gender = picked("gender");
    if (!gender) { setText("home-err", "pickGender"); return; }
    store.set("st.name", name);
    store.set("st.gender", gender);
    store.set("st.pref", picked("pref") || "any");
    try { await getMic(); }
    catch (err) { setText("home-err", err.message === "https" ? "micHttps" : "micDenied"); return; }
    startSearch();
  });

  // ---------- waiting ----------
  let tipTimer = 0, tipIndex = 0;
  function joinQueue() {
    socket.emit("join", profile());
  }
  function startSearch() {
    show("wait");
    $("same-note").hidden = store.get("st.pref", "any") !== "same";
    tipIndex = Math.floor(Math.random() * t("tips").length);
    $("wait-tip").textContent = t("tips")[tipIndex];
    clearInterval(tipTimer);
    tipTimer = setInterval(() => { tipIndex = (tipIndex + 1) % t("tips").length; $("wait-tip").textContent = t("tips")[tipIndex]; }, 7000);
    joinQueue();
  }
  function stopWaiting() { clearInterval(tipTimer); }
  $("cancel-wait").onclick = () => { socket.emit("cancel"); stopWaiting(); stopMic(); show("home"); };

  // ---------- call (WebRTC, "perfect negotiation") ----------
  let pc = null, polite = false, makingOffer = false, ignoreOffer = false, tracksAdded = false;
  let remoteStream = null, remoteLevel = null, camTrack = null, camSender = null;
  let callStart = 0, callSecs = 0, clockTimer = 0, partnerName = "", restarted = false;

  socket.on("matched", ({ partner, polite: isPolite, topic, room }) => {
    stopWaiting();
    partnerName = partner.name;
    polite = isPolite;
    currentRoom = room || null;
    $("p-name").textContent = partner.name;
    $("p-initial").textContent = initial(partner.name);
    $("p-rating").textContent = partner.rating ? `★ ${partner.rating}` : "";
    $("tile-partner").classList.remove("has-video");
    $("tile-me").classList.remove("has-video");
    setTopic(topic, false);
    setStatus("connecting");
    setMuted(false);
    show("call");
    startClock();
    createPeer();
  });

  function setStatus(key, ok) { setText("call-status", key); $("call-status").classList.toggle("ok", !!ok); }

  function addMicTracks() {
    if (tracksAdded || !pc || !localStream) return;
    tracksAdded = true;
    localStream.getAudioTracks().forEach(tr => pc.addTrack(tr, localStream));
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
      if (st === "connected") setStatus("connected", true);
      else if (st === "disconnected") setStatus("weak");
      else if (st === "failed") {
        if (!restarted) { restarted = true; setStatus("retrying"); pc.restartIce(); }
        else setStatus("failed");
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

  function startClock() {
    callStart = Date.now(); callSecs = 0;
    clearInterval(clockTimer);
    const draw = () => {
      callSecs = Math.floor((Date.now() - callStart) / 1000);
      $("timer").textContent = fmt(callSecs);
    };
    draw(); clockTimer = setInterval(draw, 1000);
  }

  function cleanupCall() {
    clearInterval(clockTimer);
    stopCamera(false);
    if (remoteLevel) { unwatch(remoteLevel); remoteLevel = null; }
    if (pc) { pc.ontrack = pc.onicecandidate = pc.onnegotiationneeded = pc.onconnectionstatechange = null; pc.close(); }
    pc = null; remoteStream = null; currentRoom = null;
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
    if (by === "partner") toast(t("partnerTopic", { name: partnerName }));
  });

  // ---------- mute ----------
  let isMuted = false;
  function drawMute() {
    $("mute").setAttribute("aria-pressed", String(isMuted));
    $("mute").lastElementChild.textContent = isMuted ? t("muted") : t("mute");
  }
  function setMuted(m) {
    isMuted = m;
    const tr = localStream?.getAudioTracks()[0];
    if (tr) tr.enabled = !m;
    drawMute();
  }
  $("mute").onclick = () => setMuted(!isMuted);

  // ---------- camera: each person decides for themselves ----------
  function drawCam() {
    $("cam").setAttribute("aria-pressed", String(!!camTrack));
    $("cam").lastElementChild.textContent = camTrack ? t("cameraOff") : t("camera");
  }
  $("cam").onclick = () => { camTrack ? stopCamera(true) : startCamera(); };
  async function startCamera() {
    if (!pc || camTrack) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
      if (!pc) { s.getTracks().forEach(tr => tr.stop()); return; }
      camTrack = s.getVideoTracks()[0];
      $("local-video").srcObject = new MediaStream([camTrack]);
      $("tile-me").classList.add("has-video");
      camSender = pc.addTrack(camTrack, localStream);
      drawCam();
      socket.emit("video-state", { on: true });
    } catch {
      toast(t("camFail"));
    }
  }
  function stopCamera(notify) {
    if (camTrack) camTrack.stop();
    if (pc && camSender) { try { pc.removeTrack(camSender); } catch {} }
    camTrack = null; camSender = null;
    $("local-video").srcObject = null;
    $("tile-me").classList.remove("has-video");
    drawCam();
    if (notify) socket.emit("video-state", { on: false });
  }
  function showPartnerVideo(on) {
    $("tile-partner").classList.toggle("has-video", on);
    if (on) $("remote-video").play().catch(() => {});
  }
  socket.on("video-state", ({ on }) => {
    if (on) { showPartnerVideo(true); toast(t("camOn", { name: partnerName })); }
    else {
      showPartnerVideo(false);
      if (remoteStream) remoteStream.getVideoTracks().forEach(tr => remoteStream.removeTrack(tr));
    }
  });

  // ---------- leave ----------
  $("end").onclick = () => { socket.emit("leave", { reason: "end" }); cleanupCall(); showRate(); };
  $("skip").onclick = () => { socket.emit("leave", { reason: "skip" }); cleanupCall(); toast(t("searchingNew")); startSearch(); };
  socket.on("partner-left", ({ reason }) => {
    if (!pc) return;
    cleanupCall();
    const key = reason === "skip" ? "partnerSkipped" : reason === "disconnect" ? "partnerLost" : "partnerEnded";
    showRate(key, { name: partnerName });
  });

  // ---------- report ----------
  function drawReasons() {
    const picked = document.querySelector('[name="reason"]:checked')?.value;
    $("reasons").innerHTML = t("reasons").map((r, i) =>
      `<label><input type="radio" name="reason" value="${i}"${String(i) === picked ? " checked" : ""}> <span>${r}</span></label>`).join("");
  }
  $("reasons").addEventListener("change", () => { $("report-send").disabled = false; });
  $("report").onclick = () => {
    $("report-send").disabled = true;
    drawReasons();
    document.querySelectorAll('[name="reason"]').forEach(r => { r.checked = false; });
    $("m-report").hidden = false;
  };
  $("report-cancel").onclick = () => { $("m-report").hidden = true; };
  $("report-send").onclick = () => {
    const pick = document.querySelector('[name="reason"]:checked');
    socket.emit("report", { reason: pick ? T.en.reasons[pick.value] : "" });
    cleanupCall();
    showRate("reportedSub", null, true);
  };
  socket.on("blocked-id", ({ id }) => {
    const list = store.get("st.blocked", []);
    if (id && !list.includes(id)) { list.push(id); store.set("st.blocked", list.slice(-200)); }
  });

  // ---------- rating ----------
  function showRate(subKey, vars, reported) {
    $("done-time").textContent = fmt(callSecs);
    setText("rate-title", reported ? "reported" : "callEnded");
    setText("rate-sub", subKey || "duration", vars);
    $("rate-thanks").hidden = true;
    $("rate-box").hidden = !!reported;
    $("rate-stars").innerHTML = [1, 2, 3, 4, 5].map(n =>
      `<button type="button" data-n="${n}" aria-label="${t("rateN", { n })}">★</button>`).join("");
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
    catch { show("home"); setText("home-err", "micFail"); }
  };
  $("home-btn").onclick = () => { stopMic(); show("home"); };

  applyLang();
})();
