import { Cursor } from "animal-island-ui";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { MainWindow } from "./windows/MainWindow";
import { FloatWindow } from "./windows/FloatWindow";
import "./App.css";

function App() {
  const Window = getCurrentWebviewWindow().label === "float" ? FloatWindow : MainWindow;
  return (
    <Cursor forceAll={false}>
      <Window />
    </Cursor>
  );
}

export default App;
