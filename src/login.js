import { session, navigate } from "./session.js";
import { app, toast } from "./ui.js";
const requested = new URLSearchParams(location.search).get("return") || "/console/";
// Only allow known local routes; never execute a supplied URL or cross-origin return.
const safe = /^\/(console|record|tournaments)\/(?:\?[^#]*)?$/.test(requested) ? requested : "/console/";
const destination = `..${safe}`;
const demoName = "scorer";
const demoPassword = "volley-demo";
app.innerHTML = `<section class="workspace-login page-enter">
  <img class="brand-mark" src="../assets/volley-record.svg" alt="" /><h1>登录赛事控制台</h1>
  <p>使用公开体验账号管理赛事。数据保存在当前浏览器。</p>
  <form id="login-form">
    <label class="field">体验账号<input name="username" autocomplete="off" required placeholder="scorer" autocapitalize="none"></label>
    <label class="field">体验密码<input name="password" type="password" autocomplete="off" required placeholder="输入体验密码"></label>
    <p id="login-error" role="alert" hidden></p>
    <button id="enter-demo" class="primary-button blue" type="submit">登录 <span>→</span></button>
    <button id="fill-demo" class="ghost-button" type="button">填入公开体验账号</button>
  </form>
  <a class="text-button" href="../record/">游客直接开始记录 →</a>
</section>`;
const form = app.querySelector("form");
const errorMessage = app.querySelector("#login-error");
form.querySelector("#fill-demo").onclick = () => {
  form.elements.username.value = demoName;
  form.elements.password.value = demoPassword;
  errorMessage.hidden = true;
  form.querySelector("#enter-demo").focus();
};
form.onsubmit = async event => {
  event.preventDefault();
  if (form.elements.username.value.trim() !== demoName || form.elements.password.value !== demoPassword) {
    errorMessage.textContent = "体验账号或密码不正确，可点击下方按钮填入公开账号。";
    errorMessage.hidden = false;
    return;
  }
  const submit = form.querySelector("#enter-demo");
  submit.disabled = true;
  try { await session.enterDemo(); navigate(destination); }
  catch { toast("无法保存体验会话，请检查浏览器存储设置。", "error"); submit.disabled = false; }
};
