import { app } from "./app";

const port = Number(process.env.PORT) || 4000;

app.listen(port, (err) => {
  if (err) throw err;
  console.log(`API listening on http://localhost:${port}`);
});
