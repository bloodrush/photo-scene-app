export function show(screenId) {
  document.querySelectorAll(".screen").forEach((el) => {
    el.hidden = el.id !== screenId;
  });
}

window.show = show;

function init() {
  if (localStorage.getItem("disclosure-accepted")) {
    show("screen-photos");
  } else {
    show("screen-disclosure");
  }

  document.getElementById("btn-disclosure-accept").addEventListener("click", () => {
    localStorage.setItem("disclosure-accepted", "1");
    show("screen-photos");
  });

  console.log("Photo Director ready");
}

init();
