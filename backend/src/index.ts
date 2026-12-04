import express, { type Express, type Request, type Response } from "express";

import { runUsers } from "./example/users/users.js";
import { attachTicTacToe } from "./tictactoe/server.js";

const app: Express = express();
const port = 3000;

app.use(express.json());

app.get("/", (req: Request, res: Response) => {
  res.send("Hello World!");
});

const server = app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

attachTicTacToe(server);

runUsers(app);
