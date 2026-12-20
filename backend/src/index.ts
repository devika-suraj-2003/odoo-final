import { app } from "./app";
import { remindDueTomorrow } from "./services/tool.service";

const port = Number(process.env.PORT) || 4000;

app.listen(port, (err) => {
  if (err) throw err;
  console.log(`API listening on http://localhost:${port}`);
});

// Once an hour: "return the tool tomorrow" reminders (each farmer is told once per tool).
const remind = () => remindDueTomorrow().catch((err: unknown) => console.warn("Tool reminders failed:", err));
setTimeout(remind, 10_000).unref();
setInterval(remind, 60 * 60_000).unref();
