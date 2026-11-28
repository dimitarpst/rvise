import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public", { recursive: true });
copyFileSync("panel/dist/index.html", "public/panel.html");
console.log("panel -> public/panel.html");
