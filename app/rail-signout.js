// The side menu's last button reuses the existing sign-out action in the account menu.
document.querySelector("#rail-sign-out")?.addEventListener("click", () => {
  document.querySelector("#sign-out")?.click();
});
