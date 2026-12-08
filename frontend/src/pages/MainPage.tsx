import CreatePanel from "../components/CreatePanel";
import Footer from "../components/Footer";

export default function MainPage() {
  return (
    <div className="w-full flex flex-col">
      <div className="flex-1 flex items-center justify-center">
        <CreatePanel />
      </div>
      <Footer />
    </div>
  );
}
