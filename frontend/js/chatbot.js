/* ==========================================================================
   PBR VITS College Event Management System
   AI CHATBOT INTEGRATION — Floating project-aware assistant widget.
   Uses the existing API client (js/api.js) and /api/chatbot/message endpoint.
   Added as a safe, self-contained extension; it does not modify existing pages.
   ========================================================================== */

(function () {
    "use strict";

    var sessionId = sessionStorage.getItem("pbr_chat_session");
    if (!sessionId) {
        sessionId = "sess-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
        sessionStorage.setItem("pbr_chat_session", sessionId);
    }

    var history = [];
    var isSending = false;
    var lastBotReply = "";

    var QUICK_PROMPTS = [
        "Show upcoming events",
        "How do I register?",
        "What events are available?",
        "Latest announcements",
        "My registrations",
        "How does this website work?"
    ];

    // ---------- helpers ----------

    function escapeHtml(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    // Small, safe markdown renderer (escape first, then format).
    function renderMarkdown(text) {
        var safe = escapeHtml(text);

        // fenced code blocks
        safe = safe.replace(/```([a-zA-Z0-9+#-]*)\n?([\s\S]*?)```/g, function (m, lang, code) {
            return "<pre class=\"pbr-chat-code\"><code>" + code.replace(/\n$/, "") + "</code></pre>";
        });

        // inline code
        safe = safe.replace(/`([^`\n]+)`/g, "<code class=\"pbr-chat-inline\">$1</code>");

        // bold
        safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

        // italics (_text_)
        safe = safe.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

        // line breaks
        safe = safe.replace(/\n/g, "<br>");

        return safe;
    }

    function el(tag, className, html) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (html != null) node.innerHTML = html;
        return node;
    }

    // ---------- DOM construction ----------

    var button = el("button", "pbr-chat-fab", '<i class="bi bi-chat-dots-fill"></i>');
    button.type = "button";
    button.setAttribute("aria-label", "Open AI Assistant");
    button.title = "PBR VITS AI Assistant";

    var panel = el("div", "pbr-chat-panel pbr-chat-hidden");
    panel.innerHTML =
        '<div class="pbr-chat-header">' +
        '  <div class="pbr-chat-header-info">' +
        '    <div class="pbr-chat-avatar"><i class="bi bi-robot"></i></div>' +
        '    <div>' +
        '      <div class="pbr-chat-title">PBR VITS AI Assistant</div>' +
        '      <div class="pbr-chat-subtitle">Event Management Assistant</div>' +
        '    </div>' +
        '  </div>' +
        '  <div class="pbr-chat-header-actions">' +
        '    <button type="button" class="pbr-chat-icon-btn" id="pbr-chat-clear" title="Clear chat"><i class="bi bi-trash3"></i></button>' +
        '    <button type="button" class="pbr-chat-icon-btn" id="pbr-chat-close" title="Minimize"><i class="bi bi-dash-lg"></i></button>' +
        '  </div>' +
        '</div>' +
        '<div class="pbr-chat-messages" id="pbr-chat-messages"></div>' +
        '<div class="pbr-chat-quick" id="pbr-chat-quick"></div>' +
        '<form class="pbr-chat-input-row" id="pbr-chat-form">' +
        '  <input type="text" class="pbr-chat-input" id="pbr-chat-input" placeholder="Ask anything..." autocomplete="off" />' +
        '  <button type="submit" class="pbr-chat-send" id="pbr-chat-send" title="Send"><i class="bi bi-send-fill"></i></button>' +
        '</form>';

    var messagesEl = panel.querySelector("#pbr-chat-messages");
    var quickEl = panel.querySelector("#pbr-chat-quick");
    var inputEl = panel.querySelector("#pbr-chat-input");
    var formEl = panel.querySelector("#pbr-chat-form");
    var sendBtn = panel.querySelector("#pbr-chat-send");

    function appendMessage(role, text, sources) {
        var wrap = el("div", "pbr-chat-msg pbr-chat-msg-" + role);
        var bubble = el("div", "pbr-chat-bubble", renderMarkdown(text));
        wrap.appendChild(bubble);

        if (role === "bot") {
            if (Array.isArray(sources) && sources.length) {
                var srcBox = el("div", "pbr-chat-sources");
                var label = el("div", "pbr-chat-sources-label", '<i class="bi bi-globe2"></i> Sources');
                srcBox.appendChild(label);
                var list = el("div", "pbr-chat-sources-list");
                sources.slice(0, 6).forEach(function (s) {
                    if (!s || !/^https?:\/\//i.test(String(s.url || ""))) return;
                    var a = el("a", "pbr-chat-source", escapeHtml(s.title || s.url));
                    a.href = s.url;
                    a.target = "_blank";
                    a.rel = "noopener noreferrer";
                    list.appendChild(a);
                });
                if (list.children.length) {
                    srcBox.appendChild(list);
                    wrap.appendChild(srcBox);
                }
            }

            var actions = el("div", "pbr-chat-msg-actions");
            var copyBtn = el("button", "pbr-chat-copy", '<i class="bi bi-clipboard"></i> Copy');
            copyBtn.type = "button";
            copyBtn.addEventListener("click", function () {
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(text).then(function () {
                        copyBtn.innerHTML = '<i class="bi bi-check2"></i> Copied';
                        setTimeout(function () { copyBtn.innerHTML = '<i class="bi bi-clipboard"></i> Copy'; }, 1500);
                    });
                }
            });
            actions.appendChild(copyBtn);
            wrap.appendChild(actions);
        }

        messagesEl.appendChild(wrap);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return wrap;
    }

    function appendTyping() {
        var wrap = el("div", "pbr-chat-msg pbr-chat-msg-bot pbr-chat-typing", "");
        wrap.innerHTML = '<div class="pbr-chat-bubble"><span class="pbr-dot"></span><span class="pbr-dot"></span><span class="pbr-dot"></span></div>';
        messagesEl.appendChild(wrap);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return wrap;
    }

    function renderQuickPrompts(prompts) {
        quickEl.innerHTML = "";
        (prompts || QUICK_PROMPTS).slice(0, 6).forEach(function (p) {
            var chip = el("button", "pbr-chat-chip", escapeHtml(p));
            chip.type = "button";
            chip.addEventListener("click", function () { sendMessage(p); });
            quickEl.appendChild(chip);
        });
    }

    function renderSuggestions(suggestions) {
        if (!suggestions || !suggestions.length) return;
        var holder = el("div", "pbr-chat-suggestions");
        suggestions.slice(0, 4).forEach(function (s) {
            var chip = el("button", "pbr-chat-suggestion", escapeHtml(s));
            chip.type = "button";
            chip.addEventListener("click", function () { sendMessage(s); });
            holder.appendChild(chip);
        });
        messagesEl.appendChild(holder);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    // ---------- networking ----------

    function sendMessage(text) {
        text = String(text || "").trim();
        if (!text || isSending) return;

        appendMessage("user", text);
        history.push({ role: "user", content: text });
        inputEl.value = "";
        isSending = true;
        sendBtn.disabled = true;

        var typing = appendTyping();

        API.post("/chatbot/message", {
            message: text,
            history: history.slice(-12),
            sessionId: sessionId
        }).then(function (data) {
            typing.remove();
            var reply = (data && (data.reply || data.answer)) || "I'm sorry, I couldn't generate a response.";
            lastBotReply = reply;
            appendMessage("bot", reply, data && data.sources);
            history.push({ role: "assistant", content: reply });
            renderSuggestions(data && data.suggestions);
        }).catch(function (err) {
            typing.remove();
            appendMessage("bot", "I'm unable to connect to the AI service right now. You can still use the Event Management System normally. (" + (err && err.message ? err.message : "network error") + ")");
        }).then(function () {
            isSending = false;
            sendBtn.disabled = false;
            inputEl.focus();
        });
    }

    // ---------- events ----------

    function openPanel() {
        panel.classList.remove("pbr-chat-hidden");
        button.classList.add("pbr-chat-fab-open");
        setTimeout(function () { inputEl.focus(); }, 50);
    }

    function closePanel() {
        panel.classList.add("pbr-chat-hidden");
        button.classList.remove("pbr-chat-fab-open");
    }

    button.addEventListener("click", function () {
        if (panel.classList.contains("pbr-chat-hidden")) openPanel();
        else closePanel();
    });

    panel.querySelector("#pbr-chat-close").addEventListener("click", closePanel);
    panel.querySelector("#pbr-chat-clear").addEventListener("click", function () {
        messagesEl.innerHTML = "";
        history = [];
        renderQuickPrompts();
        appendMessage("bot", "Chat cleared. How can I help you with PBR VITS events?");
    });

    formEl.addEventListener("submit", function (e) {
        e.preventDefault();
        sendMessage(inputEl.value);
    });

    // ---------- init ----------

    function init() {
        document.body.appendChild(button);
        document.body.appendChild(panel);
        renderQuickPrompts();
        appendMessage("bot", "Hi! I'm the **PBR VITS AI Assistant** 👋 — your Event Management Assistant.\n\nAsk me about events, registration, announcements, feedback, or any general question (like *\"What is Java?\"*).");

        // Try to load server-defined quick prompts (falls back to defaults).
        if (window.API && API.get) {
            API.get("/chatbot/quick-prompts").then(function (data) {
                if (data && Array.isArray(data.prompts) && data.prompts.length) {
                    renderQuickPrompts(data.prompts);
                }
            }).catch(function () { /* keep defaults */ });
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
