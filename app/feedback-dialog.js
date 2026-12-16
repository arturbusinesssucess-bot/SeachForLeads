import { getNeonAuth } from "../public/neon-auth-client.v1.js";
import { showToast } from "./toast.js?v=app-toast-20261214";

const dialog = document.createElement("dialog");
dialog.className = "app-feedback";
dialog.setAttribute("aria-labelledby", "app-feedback-title");
dialog.innerHTML = `
  <form novalidate>
    <header>
      <h2 id="app-feedback-title">Enviar feedback</h2>
      <button type="button" class="app-feedback-close" data-close aria-label="Fechar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </header>
    <p class="app-feedback-lead">Relate um bug, sugira uma ideia ou conte o que está funcionando bem.</p>
    <textarea name="message" maxlength="2000" aria-label="Seu feedback" placeholder="“Queria poder filtrar os leads por bairro.”"></textarea>
    <p class="app-feedback-meta"><span role="status" aria-live="polite" data-status></span><span data-count>0/2000</span></p>
    <p class="app-feedback-note">Não inclua senhas ou dados de cartão.</p>
    <footer>
      <button type="button" class="app-feedback-cancel" data-close>Cancelar</button>
      <button type="submit" class="app-feedback-send" disabled>Enviar</button>
    </footer>
  </form>`;
document.body.append(dialog);

const form = dialog.querySelector("form");
const field = dialog.querySelector("textarea");
const send = dialog.querySelector(".app-feedback-send");
const status = dialog.querySelector("[data-status]");
const count = dialog.querySelector("[data-count]");
let busy = false;

function sync() {
  count.textContent = `${field.value.length}/2000`;
  send.disabled = busy || !field.value.trim();
}

document.addEventListener("click", (event) => {
  if (!event.target.closest?.("[data-open-feedback]") || dialog.open) return;
  status.textContent = "";
  sync();
  dialog.showModal();
  field.focus();
});
for (const button of dialog.querySelectorAll("[data-close]")) button.addEventListener("click", () => dialog.close());
let pressedOutside = false;
dialog.addEventListener("pointerdown", (event) => { pressedOutside = event.target === dialog; });
dialog.addEventListener("click", (event) => {
  if (pressedOutside && event.target === dialog) dialog.close();
});
field.addEventListener("input", () => {
  status.textContent = "";
  sync();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const message = field.value.trim();
  if (message.length < 10) {
    status.textContent = "Escreva pelo menos 10 caracteres.";
    field.focus();
    return;
  }
  busy = true;
  sync();
  status.textContent = "Enviando…";
  try {
    const session = await (await getNeonAuth()).getSession();
    const token = session?.data?.session?.token;
    if (!token) throw new Error("AUTH_REQUIRED");
    const response = await fetch("/api/feedback", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind: "suggestion", message }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(response.status === 429 ? "RATE_LIMIT" : response.status === 401 ? "AUTH_REQUIRED" : "SEND_FAILED");
    field.value = "";
    status.textContent = "";
    dialog.close();
    showToast("Feedback enviado. Obrigado!", "success");
  } catch (error) {
    status.textContent = error.message === "RATE_LIMIT"
      ? "Você já enviou vários feedbacks. Tente de novo mais tarde."
      : error.message === "AUTH_REQUIRED"
        ? "Sua sessão expirou. Entre de novo para enviar."
        : "Não foi possível enviar agora. Tente de novo.";
  } finally {
    busy = false;
    sync();
  }
});
