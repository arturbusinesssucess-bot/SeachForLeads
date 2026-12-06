import { createRoot } from "react-dom/client";
import Loader15 from "../components/ui/loader-15";

const host = document.querySelector("#auth-loader-root");
if (host) createRoot(host).render(<Loader15 />);

