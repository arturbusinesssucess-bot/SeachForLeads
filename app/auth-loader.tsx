import { createRoot } from "react-dom/client";
import Loader15 from "../components/ui/loader-15";

const hosts = document.querySelectorAll("#auth-loader-root, #app-loader-root");
hosts.forEach((host) => createRoot(host).render(<Loader15 />));

