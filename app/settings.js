import { setAvatarGradient } from "../public/user-avatar.v1.js?v=avatar-gradients-20261207";
import { showToast } from "./toast.js?v=app-toast-20261214";
import { getNeonAuth } from "../public/neon-auth-client.v1.js";
import { createCustomStage, getPipeline, getDefaultPipeline, isCustomStage, isOpenStage, MAX_PIPELINE_STAGES, MAX_STAGE_NAME_LENGTH, savePipeline, STAGE_COLOR_OPTIONS, validatePipeline, validateStageName } from "./pipeline.js?v=mobile-sync-20261126";

const SECTIONS = new Set(["general", "profile", "security", "account", "usage", "pipeline", "feedback"]);
const copyStages = (stages) => stages.map(({ key, label, color }) => ({ key, label, color }));
const equalStages = (left, right) => JSON.stringify(left) === JSON.stringify(right);

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function moveArrow() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "/public/app-icons/sprite.svg?v=heroicons-1#arrow-right");
  svg.append(use);
  return svg;
}

export function initializeSettings({ getAuthInstance = () => null, onProfileUpdated, isStageInUse = () => false } = {}) {
  const root = document.querySelector('[data-view="settings"]');
  if (!root) return null;
  const tabs = [...root.querySelectorAll("[data-settings-tab]")];
  const panels = [...root.querySelectorAll("[data-settings-panel]")];
  const tablist = root.querySelector('[role="tablist"]');
  const profileForm = root.querySelector("#settings-profile-form");
  const nameInput = root.querySelector("#settings-display-name");
  const emailInput = root.querySelector("#settings-email");
  const profileSave = root.querySelector("#settings-profile-save");
  const profileCancel = root.querySelector("#settings-profile-cancel");
  const profileStatus = root.querySelector("#settings-profile-status");
  const signInMethod = root.querySelector("#settings-sign-in-method");
  const passwordHelp = root.querySelector("#settings-password-help");
  const resetButton = root.querySelector("#settings-password-reset");
  const googlePasswordLink = root.querySelector("#settings-password-google");
  const securityStatus = root.querySelector("#settings-security-status");
  const pipelineList = root.querySelector("#settings-pipeline-list");
  const pipelineAdd = root.querySelector("#settings-pipeline-add");
  const pipelineCount = root.querySelector("#settings-pipeline-count");
  const pipelineSave = root.querySelector("#settings-pipeline-save");
  const pipelineCancel = root.querySelector("#settings-pipeline-cancel");
  const pipelineDefault = root.querySelector("#settings-pipeline-default");
  const pipelineStatus = root.querySelector("#settings-pipeline-status");
  const feedbackForm = root.querySelector("#settings-feedback-form");
  const feedbackKind = root.querySelector("#settings-feedback-kind");
  const feedbackMessage = root.querySelector("#settings-feedback-message");
  const feedbackSubmit = root.querySelector("#settings-feedback-submit");
  const feedbackStatus = root.querySelector("#settings-feedback-status");
  if (!tablist || !profileForm || !nameInput || !emailInput || !profileSave || !profileCancel || !profileStatus || !signInMethod || !passwordHelp || !resetButton || !googlePasswordLink || !securityStatus || !pipelineList || !pipelineAdd || !pipelineCount || !pipelineSave || !pipelineCancel || !pipelineDefault || !pipelineStatus || !feedbackForm || !feedbackKind || !feedbackMessage || !feedbackSubmit || !feedbackStatus || tabs.length !== SECTIONS.size || panels.length !== SECTIONS.size) return null;

  const mobile = window.matchMedia("(max-width: 767px)");
  const coarsePointer = window.matchMedia("(pointer: coarse)");
  let currentUser = null;
  let userRevision = 0;
  let savedName = "";
  let profileBusy = false;
  let passwordBusy = false;
  let resetSent = false;
  let savedStages = [];
  let draftStages = [];
  let pipelineBusy = false;
  let pipelinePending = false;
  let draggingKey = null;

  function showSection(section) {
    const selected = SECTIONS.has(section) ? section : "general";
    for (const tab of tabs) {
      const active = tab.dataset.settingsTab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.dataset.settingsPanel !== selected;
    return selected;
  }

  function updateOrientation() { tablist.setAttribute("aria-orientation", mobile.matches ? "horizontal" : "vertical"); }
  updateOrientation();
  mobile.addEventListener("change", updateOrientation);
  for (const tab of tabs) tab.addEventListener("click", () => showSection(tab.dataset.settingsTab));
  tablist.addEventListener("keydown", (event) => {
    const target = event.target.closest("[data-settings-tab]");
    if (!target || event.altKey || event.ctrlKey || event.metaKey) return;
    const index = tabs.indexOf(target);
    let next = index;
    const forward = mobile.matches ? "ArrowRight" : "ArrowDown";
    const backward = mobile.matches ? "ArrowLeft" : "ArrowUp";
    if (event.key === forward) next = (index + 1) % tabs.length;
    else if (event.key === backward) next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    showSection(tabs[next].dataset.settingsTab);
    tabs[next].focus();
  });
  for (const shortcut of root.querySelectorAll("[data-settings-open]")) shortcut.addEventListener("click", () => {
    const selected = showSection(shortcut.dataset.settingsOpen);
    panels.find((panel) => panel.dataset.settingsPanel === selected)?.focus({ preventScroll: true });
  });

  function refreshProfileButtons() {
    const dirty = nameInput.value !== savedName;
    nameInput.disabled = !currentUser || profileBusy;
    profileSave.disabled = !currentUser || profileBusy || !dirty;
    profileCancel.disabled = !currentUser || profileBusy || !dirty;
    profileSave.setAttribute("aria-busy", String(profileBusy));
    const label = profileSave.querySelector(".app-button-label");
    if (label) label.textContent = profileBusy ? "Salvando…" : "Salvar alterações";
  }

  function renderIdentity() {
    const display = currentUser?.displayName?.trim() || currentUser?.email?.split("@")[0] || "Sua conta";
    const email = currentUser?.email || "";
    root.querySelector("#settings-profile-name").textContent = display;
    root.querySelector("#settings-profile-email").textContent = email;
    root.querySelector("#settings-account-name").textContent = display;
    root.querySelector("#settings-account-email").textContent = email || "E-mail não informado";
    setAvatarGradient(root.querySelector("#settings-profile-avatar"), email || display);
    emailInput.value = email;
  }

  nameInput.addEventListener("input", () => {
    nameInput.setCustomValidity("");
    nameInput.removeAttribute("aria-invalid");
    profileStatus.textContent = "";
    refreshProfileButtons();
  });
  nameInput.addEventListener("invalid", () => {
    profileStatus.textContent = "Use um nome de 2 a 80 caracteres.";
    nameInput.setAttribute("aria-invalid", "true");
  });
  profileCancel.addEventListener("click", () => {
    if (profileBusy) return;
    nameInput.value = savedName;
    nameInput.setCustomValidity("");
    nameInput.removeAttribute("aria-invalid");
    profileStatus.textContent = "Alterações descartadas.";
    refreshProfileButtons();
  });
  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || profileBusy) return;
    const displayName = nameInput.value.trim();
    if (displayName.length < 2 || displayName.length > 80) {
      nameInput.setCustomValidity("Use um nome de 2 a 80 caracteres.");
      nameInput.setAttribute("aria-invalid", "true");
      profileStatus.textContent = "Use um nome de 2 a 80 caracteres.";
      nameInput.reportValidity();
      return;
    }
    const user = currentUser, revision = userRevision;
    profileBusy = true;
    profileStatus.textContent = "Salvando seu nome…";
    refreshProfileButtons();
    try {
      const auth = await getNeonAuth();
      await auth.updateUser({ name: displayName });
      if (revision !== userRevision || user !== currentUser) return;
      savedName = displayName;
      nameInput.value = displayName;
      renderIdentity();
      profileStatus.textContent = "Nome atualizado.";
      showToast("Nome atualizado.", "success");
      try { onProfileUpdated?.(displayName); } catch {}
    } catch {
      if (revision === userRevision) {
        profileStatus.textContent = "Não foi possível salvar seu nome. Tente novamente.";
        showToast(profileStatus.textContent, "error");
      }
    } finally {
      if (revision === userRevision) { profileBusy = false; refreshProfileButtons(); }
    }
  });

  function canResetPassword() {
    return Boolean(currentUser?.email);
  }

  function refreshSecurity() {
    const providers = currentUser?.providerData || [];
    const names = [...new Set(providers.map((provider) => provider.providerId === "google.com" ? "Google" : provider.providerId === "password" ? "E-mail e senha" : "Outro provedor"))];
    signInMethod.textContent = currentUser ? names.join(", ") || "Neon Auth" : "Entre na sua conta para continuar.";
    const canReset = canResetPassword();
    const usesGoogle = providers.some(({ providerId }) => providerId === "google.com");
    resetButton.hidden = !canReset;
    resetButton.disabled = !canReset || passwordBusy || resetSent;
    resetButton.setAttribute("aria-busy", String(passwordBusy));
    googlePasswordLink.hidden = !usesGoogle;
    const label = resetButton.querySelector(".app-button-label");
    if (label) label.textContent = passwordBusy ? "Enviando…" : resetSent ? "E-mail enviado" : "Enviar e-mail para redefinir senha";
    const instructions = [];
    if (canReset) instructions.push("Enviaremos um link para redefinir sua senha do SearchForLeads ao e-mail da conta.");
    const fallback = currentUser ? "A redefinição de senha está indisponível para o método de acesso da sua conta." : "Entre na sua conta para ver as opções de acesso.";
    passwordHelp.textContent = instructions.join(" ") || fallback;
  }
  resetButton.addEventListener("click", async () => {
    if (!canResetPassword() || passwordBusy || resetSent) return;
    let auth;
    try { auth = await getNeonAuth(); }
    catch { securityStatus.textContent = "Não foi possível confirmar sua sessão. Entre novamente."; showToast(securityStatus.textContent, "error"); return; }
    const user = currentUser, revision = userRevision;
    passwordBusy = true;
    securityStatus.textContent = "Enviando o e-mail de redefinição…";
    refreshSecurity();
    try {
      await auth.requestPasswordReset({ email: user.email, redirectTo: `${window.location.origin}/auth?mode=login` });
      if (revision !== userRevision || user !== currentUser) return;
      resetSent = true;
      securityStatus.textContent = "E-mail enviado. Confira sua caixa de entrada e a pasta de spam.";
      showToast("E-mail de redefinição enviado.", "success");
    } catch (error) {
      if (revision === userRevision) {
        securityStatus.textContent = error?.code === "TOO_MANY_REQUESTS" ? "Muitas tentativas em pouco tempo. Aguarde antes de solicitar outro e-mail." : "Não foi possível enviar o e-mail. Tente novamente.";
        showToast(securityStatus.textContent, "error");
      }
    } finally {
      if (revision === userRevision) { passwordBusy = false; refreshSecurity(); }
    }
  });

  function pipelineDirty() { return !equalStages(draftStages, savedStages); }
  function openStageCount() { return draftStages.filter(({ key }) => isOpenStage(key)).length; }
  function refreshPipelineButtons() {
    const dirty = pipelineDirty();
    pipelineSave.disabled = !currentUser || pipelineBusy || pipelinePending || !dirty;
    pipelineCancel.disabled = !currentUser || pipelineBusy || pipelinePending || !dirty;
    pipelineDefault.disabled = !currentUser || pipelineBusy || pipelinePending || equalStages(draftStages, getDefaultPipeline());
    pipelineAdd.disabled = !currentUser || pipelineBusy || pipelinePending || draftStages.length >= MAX_PIPELINE_STAGES;
    pipelineCount.textContent = `${draftStages.length} de ${MAX_PIPELINE_STAGES} etapas`;
    pipelineSave.setAttribute("aria-busy", String(pipelineBusy));
  }

  function stageRow(key) { return [...pipelineList.children].find((row) => row.dataset.stageKey === key); }
  function updateMoveLabels(row, stage, index) {
    const name = stage.label.trim() || "etapa";
    const lastOpenIndex = openStageCount() - 1;
    for (const button of row.querySelectorAll("[data-move]")) {
      const up = button.dataset.move === "up";
      button.disabled = !currentUser || pipelineBusy || pipelinePending || (up ? index === 0 : index === lastOpenIndex);
      const label = `Mover ${name} para ${up ? "cima" : "baixo"}`;
      button.setAttribute("aria-label", label);
      button.title = label;
    }
    row.querySelector("[data-remove-stage]")?.setAttribute("aria-label", `Remover ${name}`);
  }

  function colorDot(color) {
    const dot = node("span", "stage-color-dot");
    dot.dataset.stageColor = color;
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }

  function updateColorPicker(picker, stage) {
    const summary = picker.querySelector("summary");
    const color = STAGE_COLOR_OPTIONS.find((option) => option.key === stage.color);
    const label = `Cor de ${stage.label.trim() || "etapa"}: ${color.label}`;
    summary.setAttribute("aria-label", label);
    summary.title = label;
    summary.firstElementChild.dataset.stageColor = stage.color;
    for (const button of picker.querySelectorAll("[data-pick-color]")) {
      button.setAttribute("aria-pressed", String(button.dataset.pickColor === stage.color));
    }
  }

  function createColorPicker(stage) {
    const picker = node("details", "settings-stage-colors");
    picker.name = "settings-stage-colors";
    const summary = node("summary", "settings-color-trigger");
    summary.append(colorDot(stage.color));
    const palette = node("div", "settings-stage-palette");
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", "Cores da etapa");
    for (const option of STAGE_COLOR_OPTIONS) {
      const button = node("button", "settings-color-choice");
      button.type = "button";
      button.dataset.pickColor = option.key;
      button.append(colorDot(option.key), node("span", "", option.label));
      palette.append(button);
    }
    picker.append(summary, palette);
    updateColorPicker(picker, stage);
    return picker;
  }

  function renderPipeline(focusKey, direction, scroll = false) {
    const fragment = document.createDocumentFragment();
    draftStages.forEach((stage, index) => {
      const row = node("li", "settings-pipeline-row");
      row.dataset.stageKey = stage.key;
      const number = node("span", "settings-stage-number", String(index + 1).padStart(2, "0"));
      number.setAttribute("aria-hidden", "true");
      const open = isOpenStage(stage.key);
      if (open) {
        number.draggable = !!currentUser && !coarsePointer.matches;
        number.dataset.dragStage = stage.key;
        number.title = "Arraste para reordenar";
      }
      row.append(number);
      const colorPicker = createColorPicker(stage);
      if (open) {
        const field = node("div", "settings-stage-main");
        const label = node("label", "", `Etapa ${index + 1}`);
        label.htmlFor = `settings-stage-${stage.key}`;
        const input = node("input");
        input.id = label.htmlFor;
        input.type = "text";
        input.value = stage.label;
        input.minLength = 2;
        input.maxLength = MAX_STAGE_NAME_LENGTH;
        input.required = true;
        input.autocomplete = "off";
        input.disabled = !currentUser || pipelineBusy || pipelinePending;
        input.dataset.stageInput = stage.key;
        input.setAttribute("aria-describedby", "settings-pipeline-status");
        const fieldHeading = node("div", "settings-stage-heading");
        fieldHeading.append(label);
        if (isCustomStage(stage.key)) {
          const remove = node("button", "settings-stage-remove", "Remover");
          remove.type = "button";
          remove.dataset.removeStage = "";
          remove.disabled = !currentUser || pipelineBusy || pipelinePending;
          fieldHeading.append(remove);
        }
        field.append(fieldHeading, input);
        const controls = node("div", "settings-move-controls");
        for (const direction of ["up", "down"]) {
          const button = node("button", "settings-move");
          button.type = "button";
          button.dataset.move = direction;
          button.append(moveArrow());
          controls.append(button);
        }
        row.append(field, colorPicker, controls);
        updateMoveLabels(row, stage, index);
      } else {
        row.dataset.fixed = "true";
        const fixed = node("div", "settings-stage-final");
        fixed.append(node("strong", "", stage.label), node("span", "", "Etapa fixa"));
        row.append(fixed, colorPicker);
      }
      fragment.append(row);
    });
    pipelineList.replaceChildren(fragment);
    refreshPipelineButtons();
    if (focusKey) {
      const row = stageRow(focusKey);
      const target = direction ? row?.querySelector(`[data-move="${direction}"]:not([disabled])`) : null;
      const control = target || row?.querySelector("input");
      control?.focus({ preventScroll: !scroll });
      if (scroll) control?.select();
    }
  }

  function moveStage(key, targetIndex, direction) {
    const openCount = openStageCount();
    if (!currentUser || pipelineBusy || !isOpenStage(key) || targetIndex < 0 || targetIndex >= openCount) return;
    const index = draftStages.findIndex((stage) => stage.key === key);
    if (index < 0 || index === targetIndex) return;
    const [stage] = draftStages.splice(index, 1);
    draftStages.splice(targetIndex, 0, stage);
    renderPipeline(key, direction);
    pipelineStatus.textContent = `${stage.label.trim() || "Etapa"} agora está na posição ${targetIndex + 1} de ${openCount}.`;
  }

  pipelineAdd.addEventListener("click", () => {
    if (!currentUser || pipelineBusy || pipelinePending || draftStages.length >= MAX_PIPELINE_STAGES) return;
    const stage = createCustomStage(draftStages);
    draftStages.splice(openStageCount(), 0, stage);
    renderPipeline(stage.key, null, true);
    pipelineStatus.textContent = "Etapa adicionada ao rascunho. Salve o funil para aplicar.";
  });

  pipelineList.addEventListener("input", (event) => {
    const input = event.target.closest("[data-stage-input]");
    if (!input || pipelineBusy || pipelinePending) return;
    const index = draftStages.findIndex((stage) => stage.key === input.dataset.stageInput);
    if (index < 0 || !isOpenStage(draftStages[index].key)) return;
    draftStages[index].label = input.value;
    input.setCustomValidity("");
    input.removeAttribute("aria-invalid");
    pipelineStatus.textContent = "";
    const row = input.closest("li");
    updateMoveLabels(row, draftStages[index], index);
    updateColorPicker(row.querySelector(".settings-stage-colors"), draftStages[index]);
    refreshPipelineButtons();
  });
  pipelineList.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-stage]");
    if (remove && currentUser && !pipelineBusy && !pipelinePending) {
      const key = remove.closest("li").dataset.stageKey;
      if (!isCustomStage(key)) return;
      if (isStageInUse(key)) {
        pipelineStatus.textContent = "Mova os leads dessa etapa antes de removê-la.";
        return;
      }
      const index = draftStages.findIndex((stage) => stage.key === key);
      draftStages.splice(index, 1);
      renderPipeline(draftStages[Math.max(0, index - 1)].key);
      pipelineStatus.textContent = "Etapa removida do rascunho. Salve o funil para aplicar.";
      return;
    }
    const choice = event.target.closest("[data-pick-color]");
    if (choice && currentUser && !pipelineBusy && !pipelinePending) {
      const picker = choice.closest("details");
      const stage = draftStages.find((item) => item.key === picker.closest("li").dataset.stageKey);
      stage.color = choice.dataset.pickColor;
      updateColorPicker(picker, stage);
      picker.open = false;
      picker.querySelector("summary").focus({ preventScroll: true });
      pipelineStatus.textContent = "";
      refreshPipelineButtons();
      return;
    }
    const button = event.target.closest("[data-move]");
    if (!button || button.disabled || pipelinePending) return;
    const key = button.closest("[data-stage-key]")?.dataset.stageKey;
    const index = draftStages.findIndex((stage) => stage.key === key);
    moveStage(key, index + (button.dataset.move === "up" ? -1 : 1), button.dataset.move);
  });
  document.addEventListener("click", (event) => {
    for (const picker of pipelineList.querySelectorAll(".settings-stage-colors[open]")) {
      if (!picker.contains(event.target)) picker.open = false;
    }
  });
  pipelineList.addEventListener("toggle", (event) => {
    const picker = event.target;
    if (picker.open) picker.querySelector(".settings-stage-palette").scrollIntoView({ block: "nearest", inline: "nearest" });
  }, true);
  pipelineList.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const picker = event.target.closest(".settings-stage-colors[open]");
    if (!picker) return;
    event.preventDefault();
    picker.open = false;
    picker.querySelector("summary").focus({ preventScroll: true });
  });
  pipelineList.addEventListener("dragstart", (event) => {
    const handle = event.target.closest("[data-drag-stage]");
    const key = handle?.dataset.dragStage;
    if (!currentUser || pipelineBusy || pipelinePending || coarsePointer.matches || !isOpenStage(key) || !event.dataTransfer) { event.preventDefault(); return; }
    draggingKey = key;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", key);
  });
  pipelineList.addEventListener("dragover", (event) => {
    const row = event.target.closest("[data-stage-key]");
    if (!draggingKey || !row || !isOpenStage(row.dataset.stageKey)) return;
    event.preventDefault();
    for (const item of pipelineList.children) item.dataset.dropTarget = String(item === row);
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  });
  function clearDrag() { draggingKey = null; for (const row of pipelineList.children) delete row.dataset.dropTarget; }
  pipelineList.addEventListener("drop", (event) => {
    const row = event.target.closest("[data-stage-key]");
    if (!draggingKey || !row || !isOpenStage(row.dataset.stageKey)) return;
    event.preventDefault();
    const key = draggingKey, target = draftStages.findIndex((stage) => stage.key === row.dataset.stageKey);
    clearDrag();
    moveStage(key, target);
  });
  pipelineList.addEventListener("dragend", clearDrag);
  pipelineCancel.addEventListener("click", () => {
    if (pipelineBusy || pipelinePending) return;
    savedStages = copyStages(getPipeline());
    draftStages = copyStages(savedStages);
    renderPipeline();
    pipelineStatus.textContent = "Alterações descartadas.";
  });
  pipelineDefault.addEventListener("click", () => {
    if (!currentUser || pipelineBusy || pipelinePending) return;
    draftStages = copyStages(getDefaultPipeline());
    renderPipeline();
    pipelineStatus.textContent = "Etapas padrão preparadas. Salve o funil para aplicar.";
  });
  pipelineSave.addEventListener("click", async () => {
    if (!currentUser || pipelineBusy || pipelinePending || !pipelineDirty()) return;
    const removedInUse = savedStages.find(({ key }) => !draftStages.some((stage) => stage.key === key) && isStageInUse(key));
    if (removedInUse) {
      pipelineStatus.textContent = `Mova os leads de “${removedInUse.label}” antes de remover a etapa.`;
      return;
    }
    for (const input of pipelineList.querySelectorAll("input")) {
      const previousLabel = savedStages.find(({ key }) => key === input.dataset.stageInput)?.label;
      let message = "";
      try { validateStageName(input.value, previousLabel); }
      catch (error) { message = error.message; }
      input.setCustomValidity(message);
      if (!input.reportValidity()) {
        input.setAttribute("aria-invalid", "true");
        pipelineStatus.textContent = input.validationMessage;
        return;
      }
    }
    let normalized;
    try { normalized = validatePipeline(draftStages, savedStages); }
    catch (error) { pipelineStatus.textContent = error.message || "Revise os nomes e a ordem das etapas."; return; }
    const revision = userRevision;
    pipelineBusy = true;
    refreshPipelineButtons();
    try {
      await savePipeline(normalized, savedStages);
      if (revision !== userRevision) return;
      savedStages = copyStages(getPipeline());
      draftStages = copyStages(savedStages);
      pipelineStatus.textContent = "Funil sincronizado com sua conta.";
      showToast("Funil salvo.", "success");
    } catch (error) {
      if (revision === userRevision) {
        pipelineStatus.textContent = error.message || "Não foi possível sincronizar o funil. Tente novamente.";
        showToast(pipelineStatus.textContent, "error");
      }
    } finally {
      if (revision === userRevision) { pipelineBusy = false; renderPipeline(); }
    }
  });
  window.addEventListener("sfl:pipeline-changed", (event) => {
    if (pipelineBusy || !currentUser || event.detail?.uid !== currentUser.uid) return;
    const dirty = pipelineDirty();
    if (dirty) { pipelineStatus.textContent = "O funil mudou em outro dispositivo. Descarte o rascunho para carregar a versão atual."; }
    else {
      savedStages = copyStages(getPipeline());
      draftStages = copyStages(savedStages);
      renderPipeline();
    }
  });
  window.addEventListener("sfl:pipeline-sync-error", (event) => {
    if (event.detail?.uid === currentUser?.uid) pipelineStatus.textContent = "Não foi possível sincronizar o funil. Verifique sua conexão e recarregue a página.";
  });

  let feedbackBusy = false;
  feedbackForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || feedbackBusy) return;
    const kind = feedbackKind.value;
    const message = feedbackMessage.value.trim();
    if (!["like", "suggestion", "bug"].includes(kind)) {
      feedbackStatus.textContent = "Selecione uma opção antes de enviar.";
      feedbackKind.focus();
      return;
    }
    if (kind !== "like" && message.length < 10) {
      feedbackStatus.textContent = "Escreva pelo menos 10 caracteres para explicar sua sugestão ou o bug.";
      feedbackMessage.focus();
      return;
    }
    const revision = userRevision;
    feedbackBusy = true;
    feedbackSubmit.disabled = true;
    feedbackStatus.textContent = "Enviando…";
    try {
      const auth = await getNeonAuth();
      const session = await auth.getSession();
      const token = session?.data?.session?.token;
      if (!token) throw new Error("AUTH_REQUIRED");
      const response = await fetch("/api/feedback", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ kind, message }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429) throw new Error("RATE_LIMIT");
        throw new Error(result.error || "SEND_FAILED");
      }
      if (revision !== userRevision) return;
      feedbackForm.reset();
      feedbackStatus.textContent = "Obrigado! Seu feedback foi enviado.";
      showToast("Feedback enviado. Obrigado!", "success");
    } catch (error) {
      if (revision !== userRevision) return;
      feedbackStatus.textContent = error.message === "RATE_LIMIT"
        ? "Você já enviou vários feedbacks recentemente. Tente novamente mais tarde."
        : error.message === "AUTH_REQUIRED"
          ? "Sua sessão expirou. Entre novamente para enviar."
          : "Não foi possível enviar agora. Verifique sua conexão e tente de novo.";
      showToast(feedbackStatus.textContent, "error");
    } finally {
      if (revision === userRevision) {
        feedbackBusy = false;
        feedbackSubmit.disabled = !currentUser;
      }
    }
  });
  savedStages = copyStages(getPipeline());
  draftStages = copyStages(savedStages);
  renderPipeline();
  showSection("general");
  return {
    open(section = "general") { showSection(section); },
    setUser(user, { pipelinePending: pending = false } = {}) {
      userRevision++;
      currentUser = user || null;
      pipelinePending = Boolean(currentUser) && pending;
      savedName = currentUser?.displayName || "";
      profileBusy = false;
      passwordBusy = false;
      resetSent = false;
      nameInput.value = savedName;
      nameInput.setCustomValidity("");
      nameInput.removeAttribute("aria-invalid");
      profileStatus.textContent = "";
      securityStatus.textContent = "";
      pipelineStatus.textContent = "";
      feedbackStatus.textContent = "";
      feedbackForm.reset();
      feedbackSubmit.disabled = !currentUser;
      renderIdentity();
      refreshProfileButtons();
      refreshSecurity();
      savedStages = copyStages(getPipeline());
      draftStages = copyStages(savedStages);
      renderPipeline();
    },
  };
}

