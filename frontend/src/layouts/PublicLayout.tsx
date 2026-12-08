import { Outlet } from "react-router";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export const PublicLayout = () => {
  return (
    <div className="relative flex flex-col min-h-dvh lg:h-dvh font-custom overflow-hidden bg-gradient-to-br from-slate-50 via-white to-red-50/20 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[500px] h-[500px] bg-red-400/10 rounded-full blur-3xl" />
        <div className="absolute top-1/2 -right-32 w-[500px] h-[500px] bg-red-400/10 rounded-full blur-3xl" />
      </div>

      <div className="relative z-20">
        <Navbar />
      </div>
      {/* min-h-0 lets a long page (the legal ones) scroll inside the fixed height. */}
      <main className="relative z-10 flex-grow min-h-0 flex flex-col">
        <Outlet />
      </main>
      <div className="relative z-10">
        <Footer />
      </div>
    </div>
  );
};
