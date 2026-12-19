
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
  let speakAnswers = false;
  const mic = document.getElementById("dl-ai-mic"), voice = document.getElementById("dl-ai-voice");
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = document.getElementById("dl-ai-language");
  const status = document.getElementById("dl-ai-status");
  let voiceMode = false, recognition = null, speaking = false;
  const sayStatus = (ar,en) => { status.textContent = lang.value === "ar-JO" ? ar : en; };
  mic.disabled = !Recognition;
  voice.disabled = !window.speechSynthesis;
  function stopVoice() {
    voiceMode = false; mic.setAttribute("aria-pressed", "false");
    if (recognition) { const r = recognition; recognition = null; r.abort(); }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    speaking = false; status.textContent = "";
  }
  function listen() {
    if (!voiceMode || recognition || speaking || isSending || chat.hidden) return;
    const r = new Recognition(); recognition = r;
    r.lang = lang.value; r.interimResults = true; r.continuous = false;
    let final = "";
    r.onresult = e => { let preview = ""; for (let i=0;i<e.results.length;i++) { if(e.results[i].isFinal) final += e.results[i][0].transcript + " "; else preview += e.results[i][0].transcript; } input.value = (final + preview).trim(); };
    r.onerror = e => { if (recognition !== r) return; stopVoice(); sayStatus("تعذر الاستماع. اضغطي الميكروفون للمحاولة.", "Listening stopped. Tap the mic to retry."); };
    r.onend = () => { if (recognition !== r) return; recognition = null; if (!voiceMode) return; if(final.trim()) sendMessage(final); else { stopVoice(); sayStatus("لم أسمع كلاماً. حاولي مجدداً.", "No speech heard. Try again."); } };
    try { r.start(); sayStatus("جاري الاستماع…", "Listening…"); } catch { stopVoice(); }
  }
  voice.addEventListener("click", () => { speakAnswers = !speakAnswers; voice.setAttribute("aria-pressed", String(speakAnswers)); if (!speakAnswers) stopVoice(); });
  mic.addEventListener("click", () => { if (voiceMode) { stopVoice(); return; } if(isSending || !Recognition) return; voiceMode = true; speakAnswers = !!window.speechSynthesis; voice.setAttribute("aria-pressed", String(speakAnswers)); mic.setAttribute("aria-pressed", "true"); listen(); });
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

    if (!question || isSending || question.length > 2000) {
      return;
    }

    if (recognition) { const r=recognition; recognition=null; r.abort(); }
    isSending = true;
    send.disabled = true;
    input.disabled = true;
    suggestions.hidden = true;

    addMessage(question, "user"); save(question,"user");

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
          message: question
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
