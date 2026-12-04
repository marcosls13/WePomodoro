import { Routes, Route } from "react-router";
import Home from "./pages/Home";
import About from "./pages/About";
import NotFound from "./pages/NotFound";
import SignUp from "./pages/SignUp";
import TicTacToePage from "./pages/TicTacToePage";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/about" element={<About />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/tictactoe" element={<TicTacToePage />} />
      <Route path="/tictactoe/:roomId" element={<TicTacToePage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default App;
