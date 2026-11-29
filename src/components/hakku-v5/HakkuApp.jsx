"use client";
// Hakku v5 web app: the screens (HakkuTemplate.jsx) driven by the app logic (hakkuLogic.js).
import "./hakku-v5.css";
import { HakkuLogic } from "./hakkuLogic";
import { renderHakku } from "./HakkuTemplate";

export default class HakkuApp extends HakkuLogic {
  render() {
    return renderHakku(this.renderVals());
  }
}
