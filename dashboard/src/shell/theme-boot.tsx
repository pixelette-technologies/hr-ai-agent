const THEME_BOOT = `(function(){try{var stored=localStorage.getItem("hr-final-theme");if(stored==="light"||stored==="dark"){document.documentElement.dataset.theme=stored;}else if(window.matchMedia("(prefers-color-scheme: dark)").matches){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;

export function ThemeBoot() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />;
}
