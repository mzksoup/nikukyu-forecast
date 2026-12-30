import { searchPlaces } from "../services/place.js";

const NOT_FOUND = "見つかりませんでした。近くの市区町村名で試してください。";
const FAILED = "検索できませんでした。通信状態を確認して、もう一度お試しください。";

const span = (text, className) => {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text; // APIの文字列はHTMLとして解釈させない
  return element;
};

// 戻り値は、検索欄を閉じる関数
export function initPlaceSearch(onSelect) {
  const [toggle, panel, form, input, message, list] = [
    "place-toggle-button",
    "place-search",
    "place-form",
    "place-input",
    "place-message",
    "place-results",
  ].map((id) => document.getElementById(id));
  if (!toggle || !panel || !form || !input || !message || !list) return;

  let searchToken = 0; // 後から始めた検索や、閉じた後に、古い結果を出さない

  const show = (places, text = "") => {
    // 候補が出たことは、画面には出さず読み上げにだけ伝える
    message.classList.toggle("sr-only", places.length > 0);
    message.textContent = places.length ? [places.length, "件の候補があります"].join("") : text;
    list.replaceChildren(...places.map(candidate));
    list.classList.toggle("hidden", !places.length);
  };

  const setOpen = (open) => {
    searchToken++;
    panel.classList.toggle("hidden", !open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      input.focus();
    } else {
      input.value = "";
      show([]);
    }
  };

  function candidate(place) {
    const item = document.createElement("li");
    item.className = "border-b border-slate-100 last:border-0";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "w-full min-h-12 px-4 py-2 flex flex-wrap items-center gap-x-3 text-left text-base hover:bg-slate-50";
    button.append(span(place.name, "font-bold text-slate-800"), span(place.detail, "text-slate-500"));
    button.addEventListener("click", () => {
      setOpen(false);
      toggle.focus();
      onSelect(place);
    });
    item.append(button);
    return item;
  }

  toggle.addEventListener("click", () => setOpen(panel.classList.contains("hidden")));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    // スマホはキーボードをしまって、候補が隠れないようにする
    if (window.matchMedia("(pointer: coarse)").matches) input.blur();
    const token = ++searchToken;
    show([], "検索中…");
    try {
      const places = await searchPlaces(query);
      if (token !== searchToken) return;
      show(places, NOT_FOUND);
    } catch (error) {
      console.warn("地名検索に失敗しました:", error);
      if (token === searchToken) show([], FAILED);
    }
  });

  return () => setOpen(false);
}
