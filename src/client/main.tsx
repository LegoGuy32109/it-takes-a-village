import { render } from "preact";
import VillageApp from "./VillageApp.tsx";

const joinCode = new URLSearchParams(location.search).get("code")?.trim() ?? "";

render(<VillageApp initialJoinCode={joinCode} />, document.getElementById("app")!);
