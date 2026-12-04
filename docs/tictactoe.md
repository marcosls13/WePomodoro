# Tres en raya multijugador

Este documento explica cómo funciona el tres en raya de WePomodoro: las reglas, cómo se juega entre dos personas en tiempo real usando WebSockets y dónde se guarda el tablero.

## Cómo se juega

1. Abre `http://localhost:5173/tictactoe`. Se crea una sala con un nombre al azar y la URL pasa a ser `/tictactoe/<sala>` (también puedes escribir tú el nombre, por ejemplo `/tictactoe/partida1`; solo letras, números y guiones, hasta 32 caracteres).
2. Pulsa **Copiar enlace** y pásaselo a la otra persona.
3. El primero en entrar juega con **X** y el segundo con **O**. Si entra alguien más, es **espectador**: ve la partida en directo pero no puede mover. Si un jugador se va, el primer espectador ocupa su sitio.
4. Siempre empieza X, y no se puede mover hasta que estén los dos jugadores. Cuando un jugador hace clic en una casilla, el movimiento aparece al instante en todas las pantallas de la sala.
5. Gana quien consigue tres símbolos en línea (horizontal, vertical o diagonal), y se dibuja una línea verde sobre ellos. Cada jugador ve "¡Has ganado!" o "Has perdido". Si se llenan las 9 casillas sin ganador, es empate.
6. Cualquiera de los dos jugadores puede pulsar **Reiniciar partida** para empezar de nuevo; el tablero se vacía para todos.
7. Si se corta la conexión, el navegador vuelve a conectarse solo cada 1,5 segundos.

## Arquitectura

```
 Navegador A (X) ─┐                               ┌─ Map<sala, Room> en memoria
                  │   WebSocket /ws/tictactoe     │    ├─ squares: el tablero
 Navegador B (O) ─┼──── (proxy de Vite) ────► Backend    ├─ xIsNext: de quién es el turno
                  │                               │    └─ clients: Map<socket, "X" | "O" | "spectator">
 Espectador     ──┘                               └─ valida, aplica y reenvía el estado
```

La idea clave es que **el servidor es la única fuente de verdad**. El navegador solo envía "quiero poner ficha en la casilla N" y pinta el tablero que el servidor le devuelve. El servidor comprueba el turno, que la casilla esté libre y que la partida no haya terminado, así que nadie puede hacer trampas modificando el código del cliente.

### Por qué WebSockets

Con HTTP normal, el navegador pregunta y el servidor responde; el servidor no puede avisar por su cuenta de que el rival ha movido. Un WebSocket es una conexión que se queda abierta en ambas direcciones, así que en cuanto un jugador mueve, el servidor empuja el nuevo estado a todos los conectados sin que tengan que preguntar.

La conexión se abre sobre el mismo servidor HTTP de Express (puerto 3000), en la ruta `/ws/tictactoe`, usando la librería [`ws`](https://github.com/websockets/ws).

## Backend

El código está en `backend/src/tictactoe/`:

### `game.ts`: tipos y reglas

- `Squares` es el tablero: un array de 9 casillas (`"X"`, `"O"` o `null`), numeradas así:

  ```
  0 | 1 | 2
  ---------
  3 | 4 | 5
  ---------
  6 | 7 | 8
  ```

- `calculateWinner(squares)` mira las 8 líneas posibles (3 filas, 3 columnas, 2 diagonales) y devuelve el ganador y la línea ganadora, o `null`.
- `ClientMessage` y `ServerMessage` definen los mensajes del protocolo (ver abajo).
- El frontend tiene una copia de este fichero en `frontend/src/tictactoe/game.ts`, porque son dos paquetes npm independientes. Si cambias uno, cambia el otro.

### `server.ts`: las salas y la conexión

- `attachTicTacToe(server)` se llama desde `src/index.ts` y escucha el evento `upgrade` del servidor HTTP de Express. Solo acepta conexiones a `/ws/tictactoe?room=<sala>` con un nombre de sala válido; si no, cierra el socket.
- Si la sala no existe, se crea con un tablero vacío.
- Asignación de roles: si no hay X, eres X; si no hay O, eres O; si no, espectador.
- Cada mensaje se valida antes de usarlo (JSON con `type` conocido e `index` entero entre 0 y 8); lo que no es válido se ignora.
- Después de cada cambio, `broadcast` envía el estado a todos los sockets de la sala, indicando a cada uno su propio rol (`you`).
- Cuando alguien se desconecta: si era jugador, el primer espectador ocupa su sitio. Si la sala se queda vacía, se borra.

## El tablero en memoria

Todas las partidas viven en un `Map<string, Room>` dentro del proceso de Node (`rooms` en `server.ts`). Esto significa que:

- Varias salas pueden jugarse a la vez sin mezclarse.
- Mientras quede alguien en la sala, la partida se mantiene: si un jugador recarga la página, vuelve a entrar en el hueco libre y el tablero sigue igual.
- Cuando se va el último, la sala se borra y la próxima vez empieza de cero.
- Si el **backend se reinicia** (por ejemplo `make re`, o `tsx watch` recargando al guardar un fichero del backend), se pierden todas las partidas. Los navegadores se reconectan solos y empiezan con un tablero vacío.

## Protocolo de mensajes

Todos los mensajes son JSON.

**Del cliente al servidor**

| Mensaje                          | Significado                          |
| -------------------------------- | ------------------------------------ |
| `{ "type": "play", "index": 4 }` | Poner mi ficha en la casilla 4       |
| `{ "type": "reset" }`            | Vaciar el tablero y empezar de nuevo |

**Del servidor al cliente**

| Mensaje                                                                                                  | Cuándo                                                                                                                         |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `{ "type": "state", "you": "X", "squares": [...], "xIsNext": true, "players": { "X": true, "O": false } }` | Al conectar y después de cada cambio. `you` es `"X"`, `"O"` o `"spectator"`; `players` dice qué jugadores están conectados. |
| `{ "type": "error", "message": "No es tu turno" }`                                                       | Solo al cliente que hizo algo no permitido.                                                                                    |

Ejemplo de una jugada:

```
Navegador X  →  { "type": "play", "index": 4 }
Servidor     →  (a todos) { "type": "state", "you": ..., "squares": [null,null,null,null,"X",null,null,null,null], "xIsNext": false, ... }
Navegador X  →  { "type": "play", "index": 0 }
Servidor     →  (solo a X) { "type": "error", "message": "No es tu turno" }
```

## Frontend

- `frontend/src/hooks/useMultiplayer.ts`: hook de React que abre el WebSocket (`ws://` o `wss://` según la página, en `/ws/tictactoe?room=...`), guarda el último estado, el estado de la conexión y el último error, y expone `send(mensaje)`. Si la conexión se cae, reintenta cada 1,5 segundos. Cierra el socket al salir de la página o al cambiar de sala.
- `frontend/src/components/Tictactoe.tsx`: a partir del estado calcula el ganador, el empate y el mensaje ("Tu turno", "Esperando rival…", "¡Has ganado!", etc.), y pinta el tablero y los botones **Copiar enlace** y **Reiniciar partida**. Solo envía el clic si es tu turno y ya hay rival, aunque el servidor vuelve a comprobarlo.
- `Board.tsx` y `Square.tsx`: componentes visuales del tablero y de cada casilla, con la animación de la línea ganadora.
- `frontend/src/pages/TicTacToePage.tsx`: lee el nombre de la sala de la URL. Si no hay sala o no es válida, redirige a una sala nueva al azar. Las rutas `/tictactoe` y `/tictactoe/:roomId` están en `App.tsx`.
- `frontend/vite.config.ts`: el servidor de desarrollo de Vite reenvía `/ws` al backend con `ws: true`, igual que ya hacía con `/api`. Gracias a eso el navegador se conecta al mismo origen (`localhost:5173`) y no hay problemas de CORS.
