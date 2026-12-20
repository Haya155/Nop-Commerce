
(function () {
  "use strict";

  const widget = document.getElementById("dayleaf-ai-widget");

  if (!widget || widget.dataset.initialized === "true") {
    return;
  }

  widget.dataset.initialized = "true";

  const launcher = document.getElementById("dayleaf-ai-launcher");
  const chat = document.getElementById("dayleaf-ai-chat");
  const close = document.getElementById("dl-ai-close");
  const form = document.getElementById("dl-ai-form");
  const input = document.getElementById("dl-ai-input");
  const messages = document.getElementById("dl-ai-messages");
  const send = document.getElementById("dl-ai-send");
  const suggestions = document.getElementById("dl-ai-suggestions");
  const tooltip = widget.querySelector(".dayleaf-ai-tooltip");

  let isSending = false;
  const attach = document.getElementById("dl-ai-attach"), fileInput = document.getElementById("dl-ai-image-file"), preview = document.getElementById("dl-ai-image-preview"), previewImg = document.getElementById("dl-ai-preview-img");
  let imageData = "", imageVersion = 0, imageLoading = false;
  function clearImage() { imageVersion++; imageData = ""; imageLoading = false; fileInput.value = ""; previewImg.removeAttribute("src"); preview.hidden = true; }
  attach.addEventListener("click", () => { if (!isSending) fileInput.click(); });
  document.getElementById("dl-ai-remove-image").addEventListener("click", clearImage);
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0]; if (!file || isSending) return;
    clearImage(); const version = imageVersion; imageLoading = true;
    let url;
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10000000) throw Error("Invalid image");
      url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode();
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d"); ctx.fillStyle = "white"; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.85); if (data.length > 2600000) throw Error("Image too large");
      if (version !== imageVersion) return;
      imageData = data; previewImg.src = data; preview.hidden = false;
    } catch { if (version === imageVersion) { clearImage(); addMessage(widget.dataset.language === "ar" ? "اختاري صورة JPG أو PNG أو WebP أقل من 10 MB." : "Choose a JPG, PNG or WebP image under 10 MB.", "bot"); } }
    finally { if (url) URL.revokeObjectURL(url); if (version === imageVersion) imageLoading = false; }
  });

  let speakAnswers = false;
  const mic = document.getElementById("dl-ai-mic"), voice = document.getElementById("dl-ai-voice");
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = document.getElementById("dl-ai-language");
  const status = document.getElementById("dl-ai-status");
  let voiceMode = false, recognition = null, speaking = false;
  let voiceFinal = "", voiceInterim = "", voiceStartedAt = 0, silenceTimer = null, startTimer = null, elapsedTimer = null, manualStop = false, submitLock = false;
  const VOICE_MAX_MS = 60000, SILENCE_MS = 5000, START_TIMEOUT_MS = 10000;
  const voicebar = document.querySelector(".dl-ai-voicebar");
  const recordingIndicator = document.createElement("span"); recordingIndicator.className = "dl-ai-recording-indicator"; recordingIndicator.hidden = true;
  const elapsed = document.createElement("span"); elapsed.className = "dl-ai-recording-time"; elapsed.hidden = true; elapsed.textContent = "00:00";
  if (voicebar) { voicebar.append(recordingIndicator, elapsed); }
  const sayStatus = (ar,en) => { status.textContent = lang.value === "ar-JO" ? ar : en; };
  const normalizeTranscript = value => value.replace(/\s+/g, " ").trim();
  function clearVoiceTimers() { clearTimeout(silenceTimer); clearTimeout(startTimer); clearInterval(elapsedTimer); silenceTimer = startTimer = elapsedTimer = null; }
  function updateVoiceInput() { input.value = normalizeTranscript((voiceFinal + " " + voiceInterim)); input.dispatchEvent(new Event("input", { bubbles:true })); }
  function endVoiceSession(cancelled) {
    clearVoiceTimers(); recordingIndicator.hidden = true; elapsed.hidden = true;
    const r = recognition; recognition = null; if (r) { try { r.abort(); } catch {} }
    if (cancelled) { voiceFinal = voiceInterim = ""; input.value = ""; }
  }
  mic.disabled = !Recognition;
  voice.disabled = !window.speechSynthesis;
  function stopVoice() {
    manualStop = true; voiceMode = false; mic.setAttribute("aria-pressed", "false"); endVoiceSession(true);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    speaking = false; status.textContent = "";
  }
  function submitVoice() {
    if (submitLock) return; const complete = normalizeTranscript(voiceFinal + " " + voiceInterim); if (!complete) { stopVoice(); return; }
    submitLock = true; manualStop = true; voiceMode = false; mic.setAttribute("aria-pressed", "false"); endVoiceSession(false); sendMessage(complete).finally(() => { submitLock = false; });
  }
  function scheduleSilence() { clearTimeout(silenceTimer); silenceTimer = setTimeout(submitVoice, SILENCE_MS); }
  function listen() {
    if (!voiceMode || recognition || speaking || isSending || chat.hidden || Date.now() - voiceStartedAt >= VOICE_MAX_MS) return;
    const r = new Recognition(); recognition = r; r.lang = lang.value; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
    r.onstart = () => { clearTimeout(startTimer); sayStatus("عم بسمعك...", "Listening..."); recordingIndicator.hidden = false; elapsed.hidden = false; startTimer = setTimeout(() => { if (!voiceFinal && !voiceInterim) { stopVoice(); sayStatus("ما سمعت كلام، جربي مرة ثانية.", "No speech detected. Try again."); } }, START_TIMEOUT_MS); };
    r.onspeechstart = () => { clearTimeout(silenceTimer); clearTimeout(startTimer); sayStatus("عم بسمعك...", "Listening..."); };
    r.onspeechend = () => scheduleSilence();
    r.onresult = e => { clearTimeout(startTimer); let interim = ""; for (let i=e.resultIndex; i<e.results.length; i++) { const t=e.results[i][0].transcript; if (e.results[i].isFinal) { if (!voiceFinal.endsWith(t.trim())) voiceFinal += " " + t; } else interim += t; } voiceInterim = interim; updateVoiceInput(); scheduleSilence(); };
    r.onerror = e => { if (recognition !== r) return; if (e.error === "not-allowed" || e.error === "service-not-allowed") { manualStop = true; endVoiceSession(true); voiceMode = false; sayStatus("اسمحي باستخدام الميكروفون.", "Microphone permission is required."); } else if (e.error !== "aborted") { sayStatus("تعذر الاستماع، حاولي مرة أخرى.", "Listening was interrupted. Try again."); } };
    r.onend = () => { if (recognition !== r) return; recognition = null; if (!voiceMode || manualStop || Date.now() - voiceStartedAt >= VOICE_MAX_MS) { if (voiceFinal) submitVoice(); return; } if (voiceFinal || voiceInterim) { listen(); } else { listen(); } };
    try { r.start(); } catch { recognition = null; if (voiceMode) setTimeout(listen, 250); }
  }
  voice.addEventListener("click", () => { speakAnswers = !speakAnswers; voice.setAttribute("aria-pressed", String(speakAnswers)); if (!speakAnswers) stopVoice(); });
  mic.addEventListener("click", () => { if (voiceMode) { submitVoice(); return; } if(isSending || !Recognition) return; voiceMode = true; manualStop = false; voiceFinal = voiceInterim = ""; voiceStartedAt = Date.now(); speakAnswers = !!window.speechSynthesis; voice.setAttribute("aria-pressed", String(speakAnswers)); mic.setAttribute("aria-pressed", "true"); elapsedTimer = setInterval(() => { const seconds = Math.floor((Date.now()-voiceStartedAt)/1000); elapsed.textContent = String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0"); if (Date.now()-voiceStartedAt >= VOICE_MAX_MS) submitVoice(); }, 250); listen(); });
  lang.addEventListener("change", stopVoice);
  function readAnswer(answer) {
    if (!speakAnswers || !window.speechSynthesis) { listen(); return; }
    const clean = answer.split("\n").filter(x => !x.startsWith("@") && !x.startsWith("/") && !/orderdetails/i.test(x)).join(" ").replace(/https?:\/\/\S+/g, "").replace(/JOD/g, /[\u0600-\u06FF]/.test(answer) ? "دينار" : "Jordanian dinars");
    const u = new SpeechSynthesisUtterance(clean); u.lang = /[\u0600-\u06FF]/.test(answer) ? "ar-JO" : "en-US";
    const voices = speechSynthesis.getVoices(); const chosen = voices.find(v => v.lang === u.lang) || voices.find(v => v.lang.startsWith(u.lang.slice(0,2))); if(chosen) u.voice = chosen;
    speaking = true; sayStatus("جاري الرد…", "Speaking…");
    u.onend = u.onerror = () => { speaking = false; status.textContent = ""; listen(); }; speechSynthesis.speak(u);
  }
  const storageKey = "dayleaf-chat-v8:" + widget.dataset.customer;
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem(storageKey) || "[]"); if(!Array.isArray(history)) history=[]; } catch { history=[]; }
  function save(text,type) { if (/orderdetails|\/login|طلباتي|my orders|رقم الطلب|order status/i.test(text)) { history=[]; } else { history.push({text,type}); history=history.slice(-40); } try { sessionStorage.setItem(storageKey, JSON.stringify(history)); } catch {} }
  const reset = document.getElementById("dl-ai-reset");
  const greeting = messages.firstElementChild.cloneNode(true);
  reset.addEventListener("click", async function () {
    clearImage();
    if (isSending) return;
    stopVoice();
    isSending = true; reset.disabled = true; send.disabled = true; input.disabled = true;
    try {
      const token = widget.querySelector('input[name="__RequestVerificationToken"]');
      const response = await fetch(widget.dataset.chatUrl, {method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json", "RequestVerificationToken":token.value}, body:JSON.stringify({message:"__DAYLEAF_RESET__"})});
      if (!response.ok) throw new Error("Reset failed");
      history=[]; try { sessionStorage.removeItem(storageKey); } catch {} messages.replaceChildren(greeting.cloneNode(true)); suggestions.hidden = false; input.value = "";
    } catch { addMessage(widget.dataset.language === "ar" ? "تعذر مسح المحادثة." : "Could not reset the chat.", "bot"); }
    finally { isSending = false; reset.disabled = false; send.disabled = false; input.disabled = false; }
  });

  function openChat() {
    chat.hidden = false;
    tooltip.hidden = true;
    launcher.setAttribute("aria-expanded", "true");
    input.focus();
  }

  function closeChat() {
    stopVoice();
    chat.hidden = true;
    tooltip.hidden = false;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }

  launcher.addEventListener("click", function () {
    if (chat.hidden) {
      openChat();
    } else {
      closeChat();
    }
  });

  close.addEventListener("click", closeChat);

  widget.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !chat.hidden) {
      closeChat();
    }
  });

  function addMessage(text, type) {
    const message = document.createElement("div");

    message.className = "dl-ai-message dl-ai-" + type;
    message.dir = "auto";
    if (type === "bot") {
      const ar = /[\u0600-\u06FF]/.test(text);
      let target = message;
      function safeUrl(raw) {
        try { const u = new URL(raw, location.origin); return u.origin === location.origin && /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; }
      }
      function link(raw, label) {
        const url = safeUrl(raw); if (!url) return;
        const a = document.createElement("a"); a.href = url; a.textContent = label; target.appendChild(a);
      }
      text.split(/\n/).forEach(function(line) {
        if (line.startsWith("@cartcount:")) { const n = Number(line.slice(11)); if(Number.isInteger(n)) document.querySelectorAll(".cart-qty").forEach(el => el.textContent = "("+n+")"); return; }
        if (line.startsWith("• ")) { target = document.createElement("div"); target.className = "dl-ai-result"; message.appendChild(target); }
        if (!line.trim()) { target = message; return; }
        if (line.startsWith("@image:")) {
          const url = safeUrl(line.slice(7)); if (url && line.slice(7).trim()) { const img = document.createElement("img"); img.src = url; img.alt = ""; img.loading = "lazy"; img.className = "dl-ai-product-image"; target.prepend(img); } return;
        }
        if (/^\/[a-zA-Z0-9%_/-]+$/.test(line.trim())) { link(line.trim(), ar ? "عرض الصفحة" : "View page"); target.appendChild(document.createTextNode("\n")); return; }
        const row = document.createElement("div"); row.textContent = line; target.appendChild(row);
      });
    } else message.textContent = text;

    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;

    return message;
  }

  async function sendMessage(question) {
    question = question.trim();

    if ((!question && !imageData) || imageLoading || isSending || question.length > 2000) {
      return;
    }

    if (recognition) { const r=recognition; recognition=null; r.abort(); }
    isSending = true;
    send.disabled = true;
    input.disabled = true;
    suggestions.hidden = true;

    const attachedImage = imageData;
    if (!question) question = widget.dataset.language === "ar" ? "هل هذا المنتج موجود في المتجر؟" : "Is this product in the store?";
    const userMessage = addMessage(question, "user"); save(question,"user");
    if (attachedImage) { const img = document.createElement("img"); img.src = attachedImage; img.alt = "Product image"; img.className = "dl-ai-uploaded-image"; userMessage.prepend(img); clearImage(); }
    attach.disabled = true;

    input.value = "";

    const isArabic = /[\u0600-\u06FF]/.test(question);

    const loading = addMessage(
      isArabic ? "جاري تحضير الإجابة..." : "Thinking...",
      "bot"
    );

    loading.classList.add("dl-ai-loading");

    try {
      const token = widget.querySelector(
        'input[name="__RequestVerificationToken"]'
      );

      if (!token) {
        throw new Error("Security token is missing.");
      }

      const response = await fetch(widget.dataset.chatUrl, {
        method: "POST",
        credentials: "same-origin",

        headers: {
          "Content-Type": "application/json",
          "RequestVerificationToken": token.value
        },

        body: JSON.stringify({
          message: question, imageBase64: attachedImage ? attachedImage.split(",")[1] : ""
        })
      });

      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }

      const data = await response.json();

      const success = data.success ?? data.Success;
      const answer = data.answer ?? data.Answer;

      if (!success || !answer) {
        throw new Error("AI response unavailable.");
      }

      loading.remove();

      addMessage(answer, "bot");
      save(answer,"bot");
      isSending = false;
      readAnswer(answer);

    } catch (error) {
      loading.remove();

      stopVoice();
      console.error("Day & Leaf AI:", error);

      addMessage(
        isArabic
          ? "عذراً، تعذر الاتصال بالمساعد الذكي. حاولي مرة أخرى."
          : "Sorry, the AI assistant is unavailable. Please try again.",
        "bot"
      );

    } finally {
      isSending = false;
      send.disabled = false;
      attach.disabled = false;
      input.disabled = false;

      if (!chat.hidden) {
        input.focus();
      }
    }
  }

  history.forEach(m => { if(m && typeof m.text === "string" && ["user","bot"].includes(m.type)) addMessage(m.text,m.type); });
  if(history.length) suggestions.hidden=true;
  window.addEventListener("pagehide", stopVoice);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    sendMessage(input.value);
  });

  suggestions.querySelectorAll("button").forEach(function (button) {
    button.addEventListener("click", function () {
      sendMessage(button.dataset.question);
    });
  });

})();
