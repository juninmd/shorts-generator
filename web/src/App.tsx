import { ToastProvider } from "@juninmd/sonido";
import { AdminConsole } from "./components/AdminConsole";

export default function App() {
  return (
    <ToastProvider>
      <AdminConsole />
    </ToastProvider>
  );
}
