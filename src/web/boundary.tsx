import { Component, type ReactNode } from "react";
import { Button } from "./ui.tsx";

// Bir ekrandaki hata bütün paneli kapatmaz. Menü ve durdurma düğmesi kullanılabilir kalır.
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="problem">
        <p>Bu ekran açılamadı. Çalışan işler bundan etkilenmez.</p>
        <Button onClick={() => this.setState({ failed: false })}>Yeniden dene</Button>
      </div>
    );
  }
}
