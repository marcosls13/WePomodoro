import { motion, AnimatePresence, type Transition } from "motion/react";
import Timer from "../components/Timer";
import Chat from "../components/Chat";
import Games from "../components/Games";
import { useRoom } from "../hooks/useRoom";
export default function Room() {
  const room = useRoom();
  const smoothTransition: Transition = {
    type: "spring",
    bounce: 0.1,
    duration: 0.7,
  };
  if (!room)
    return <p className="p-8 dark:text-white">Reconnecting to room...</p>;
  if (room.phase === "waiting")
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center dark:text-white">
        Waiting for the creator to start the room...
      </div>
    );
  const isRestTime = room.phase === "break";
  return (
    <>
      <AnimatePresence>
        {isRestTime && (
          <motion.div
            key="break"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={smoothTransition}
            className="flex flex-col w-full h-dvh pt-14 p-4 md:p-6 gap-3 md:gap-4 md:flex-row items-stretch justify-center overflow-hidden"
          >
            <div className="w-full flex-1 min-h-0 overflow-y-auto md:h-full md:overflow-visible">
              <Games />
            </div>
            <div className="w-full h-[50vh] max-h-[55vh] shrink-0 md:h-full md:max-h-none md:w-[28rem] lg:w-[34rem] xl:w-[40rem] 2xl:w-[46rem]">
              <Chat />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        layout
        transition={smoothTransition}
        className={`flex rounded-2xl items-center justify-center bg-white z-40 dark:bg-slate-900 ${isRestTime ? "fixed top-4 left-4 px-4 py-2 text-sm shadow-md border border-gray-100" : "fixed inset-12 m-auto w-fit h-fit text-5xl md:text-9xl font-custom-timer"}`}
      >
        <Timer remaining={room.remaining} />
      </motion.div>
    </>
  );
}
