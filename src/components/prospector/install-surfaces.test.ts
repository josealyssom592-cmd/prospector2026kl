import { describe, expect, it } from "vitest";
import { installSurfaces } from "./InstallApp";

describe("convite de instalação único", () => {
  it("instalável e não dispensado: só a faixa convida; Configurações oferece instalar", () => {
    expect(installSurfaces({ installed: false, dismissed: false, canPrompt: true })).toEqual({ strip: true, settings: "prompt" });
  });
  it("dispensado: nenhum convite; a opção continua em Configurações", () => {
    expect(installSurfaces({ installed: false, dismissed: true, canPrompt: true })).toEqual({ strip: false, settings: "prompt" });
  });
  it("navegador sem prompt oficial: instruções manuais, sem insistir", () => {
    expect(installSurfaces({ installed: false, dismissed: true, canPrompt: false })).toEqual({ strip: false, settings: "instructions" });
  });
  it("já instalado: nenhum convite", () => {
    expect(installSurfaces({ installed: true, dismissed: false, canPrompt: false })).toEqual({ strip: false, settings: "installed" });
  });
});
