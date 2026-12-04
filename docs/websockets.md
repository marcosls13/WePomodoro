	# WebSockets y multijugador en WePomodoro

	Guía para la defensa: qué es un WebSocket, cómo funciona por dentro y, sobre todo, cómo lo usa este proyecto para que dos personas jueguen al tres en raya en tiempo real. Todas las referencias a código apuntan a ficheros reales del repositorio, y los ejemplos de tráfico están capturados del servidor real, no inventados.

	Si solo tienes cinco minutos, lee el [Resumen en 30 segundos](#1-resumen-en-30-segundos) y las [Preguntas típicas de la defensa](#11-preguntas-típicas-de-la-defensa).

	---

	## Índice

	1. [Resumen en 30 segundos](#1-resumen-en-30-segundos)
	2. [El problema: por qué HTTP no basta](#2-el-problema-por-qué-http-no-basta)
	3. [Qué es un WebSocket (el protocolo)](#3-qué-es-un-websocket-el-protocolo)
	4. [Mapa de ficheros del proyecto](#4-mapa-de-ficheros-del-proyecto)
	5. [El camino de una conexión, de principio a fin](#5-el-camino-de-una-conexión-de-principio-a-fin)
	6. [El backend, línea a línea](#6-el-backend-línea-a-línea)
	7. [El frontend, línea a línea](#7-el-frontend-línea-a-línea)
	8. [El protocolo de mensajes de la aplicación](#8-el-protocolo-de-mensajes-de-la-aplicación)
	9. [Escenarios completos](#9-escenarios-completos)
	10. [Concurrencia: por qué no hay condiciones de carrera](#10-concurrencia-por-qué-no-hay-condiciones-de-carrera)
	11. [Preguntas típicas de la defensa](#11-preguntas-típicas-de-la-defensa)
	12. [Limitaciones conocidas (y cómo se mejorarían)](#12-limitaciones-conocidas-y-cómo-se-mejorarían)
	13. [Cómo demostrarlo en directo](#13-cómo-demostrarlo-en-directo)

	---

	## 1. Resumen en 30 segundos

	- Cada navegador abre **una conexión WebSocket persistente** con el backend en `ws://localhost:5173/ws/tictactoe?room=<sala>`. Vite la reenvía al backend en el puerto 3000.
	- El backend (librería `ws`, montada sobre el mismo servidor HTTP que Express) guarda todas las partidas **en memoria**, en un `Map<nombreSala, Room>`.
	- Cada `Room` tiene el estado de la partida (tablero, turno, ganador…), el socket del jugador X, el del jugador O y un conjunto de espectadores.
	- **El servidor es la única fuente de verdad (servidor autoritativo).** El cliente solo dice "quiero poner ficha en la casilla N". El servidor valida, aplica el movimiento y **reenvía el estado completo a todos los sockets de la sala** (*broadcast*).
	- El cliente no calcula nada del juego: pinta lo que le llega. Por eso no se pueden hacer trampas tocando el JavaScript del navegador.

	```mermaid
	flowchart LR
		A["Navegador A<br/>(juega X)"] -- WebSocket --> V["Vite dev server<br/>:5173<br/>proxy /ws"]
		B["Navegador B<br/>(juega O)"] -- WebSocket --> V
		C["Navegador C<br/>(espectador)"] -- WebSocket --> V
		V -- WebSocket --> S["Backend Node<br/>:3000<br/>Express + ws"]
		S --- M[("rooms: Map&lt;string, Room&gt;<br/>en memoria")]
	```

	---

	## 2. El problema: por qué HTTP no basta

	HTTP clásico funciona como **petición → respuesta**, y siempre lo inicia el cliente:

	```
	Navegador:  GET /api/partida   ──►
				◄──  200 OK {tablero...}   :Servidor
	```

	En un juego multijugador, cuando el jugador X mueve, **el jugador O tiene que enterarse sin haber preguntado nada**. Con HTTP puro solo hay malas opciones:

	| Técnica | Cómo funciona | Problema |
	| --- | --- | --- |
	| *Polling* | El cliente pregunta cada X ms "¿hay cambios?" | Latencia de hasta X ms, y muchísimas peticiones inútiles. |
	| *Long polling* | El cliente pregunta y el servidor no responde hasta que haya un cambio | Funciona, pero cada mensaje es una petición HTTP nueva con todas sus cabeceras. Es complejo. |
	| *Server-Sent Events (SSE)* | El servidor mantiene abierta una respuesta y va escribiendo eventos | Solo va del servidor al cliente. Para mover haría falta además una petición HTTP aparte. |
	| **WebSocket** | Una única conexión TCP abierta en **ambas direcciones** | Es lo que usamos: cualquiera de los dos lados puede enviar en cualquier momento, con muy poca sobrecarga. |

	---

	## 3. Qué es un WebSocket (el protocolo)

	WebSocket es un protocolo estándar (**RFC 6455**) que funciona sobre TCP. Tiene dos fases: el **handshake**, que es HTTP, y la **transmisión de frames**, que ya no lo es.

	### 3.1 El handshake: de HTTP a WebSocket

	La conexión **empieza como una petición HTTP normal** que pide "cambiar de protocolo". Por eso puede usar el mismo puerto que la API de Express.

	Petición que envía el navegador (la construye automáticamente `new WebSocket(url)`):

	```http
	GET /ws/tictactoe?room=demo HTTP/1.1
	Host: localhost:3000
	Connection: Upgrade
	Upgrade: websocket
	Sec-WebSocket-Version: 13
	Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
	```

	Respuesta **real** de nuestro servidor (capturada con `curl`):

	```http
	HTTP/1.1 101 Switching Protocols
	Upgrade: websocket
	Connection: Upgrade
	Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
	```

	- `101 Switching Protocols` significa: "a partir de ahora, este socket TCP ya no habla HTTP, habla WebSocket".
	- `Sec-WebSocket-Key` es un valor aleatorio en base64 que genera el navegador.
	- `Sec-WebSocket-Accept` lo calcula el servidor así: `base64( SHA-1( Key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11" ) )`. Ese GUID está fijado en el estándar (en la librería `ws` aparece como la constante `GUID` en `lib/constants.js`). Así el navegador comprueba que el servidor entiende WebSocket de verdad y no es un servidor HTTP cualquiera que devuelve cosas por error. **No es un mecanismo de seguridad ni de autenticación.**

	Si se intenta el upgrade en una ruta que no es `/ws/tictactoe`, nuestro servidor responde (también comprobado):

	```http
	HTTP/1.1 400 Bad Request
	Connection: close
	```

	Esto pasa porque la librería `ws`, al recibir `path: WS_PATH`, ejecuta `shouldHandle(req)` y aborta con 400 cualquier upgrade cuya ruta no coincida.

	### 3.2 Los frames

	Después del `101`, los datos viajan en **frames**, unos paquetes pequeños con una cabecera de 2 a 14 bytes. Lo importante:

	| Opcode | Tipo de frame | ¿Lo usamos? |
	| --- | --- | --- |
	| `0x1` | Texto (UTF-8) | **Sí**: todos nuestros mensajes son JSON enviados como texto. |
	| `0x2` | Binario | No. |
	| `0x8` | Close (cerrar) | Sí, al cerrar la pestaña o cuando React desmonta el componente. |
	| `0x9` / `0xA` | Ping / Pong | No los usamos explícitamente (ver [limitaciones](#12-limitaciones-conocidas-y-cómo-se-mejorarían)). |

	Detalles que pueden preguntarte:

	- **Enmascaramiento (masking):** los frames que van **del cliente al servidor** van siempre enmascarados con una clave aleatoria de 4 bytes (lo exige el estándar). Así se evitan ataques de envenenamiento de caché en proxies intermedios. Los frames del servidor al cliente no van enmascarados. Ni nosotros ni la librería tenemos que hacer nada: lo gestionan el navegador y `ws`.
	- **Orden garantizado:** al ir sobre TCP, los mensajes llegan **completos y en el mismo orden** en que se enviaron. No hay que numerarlos.
	- **Mensajes, no bytes:** a diferencia de un socket TCP crudo, WebSocket entrega **mensajes completos**. Cuando llega `onmessage`, tienes el JSON entero.

	En la captura con `curl` de arriba, justo después de las cabeceras se veían los primeros frames que manda el servidor (los caracteres raros son la cabecera binaria del frame):

	```
	� {"type":"assigned","symbol":"X"}�~ �{"type":"state","room":"demo","board":[null,...],"turn":"X",...}
	```

	### 3.3 `ws://` y `wss://`

	- `ws://` es WebSocket sin cifrar (como `http://`).
	- `wss://` es WebSocket sobre TLS (como `https://`).

	El cliente elige uno u otro según cómo se haya cargado la página (`frontend/src/components/useTicTacToe.ts:32`). Si la página es `https`, el navegador **prohíbe** abrir un `ws://` sin cifrar (*mixed content*), así que hay que usar `wss://`.

	---

	## 4. Mapa de ficheros del proyecto

	| Fichero | Papel |
	| --- | --- |
	| `backend/src/index.ts` | Crea Express, arranca el servidor HTTP y le engancha el servidor WebSocket (`attachTicTacToe(server)`). |
	| `backend/src/tictactoe/server.ts` | **Todo lo de red:** salas, asignación de X/O/espectador, recepción de mensajes y broadcast. |
	| `backend/src/tictactoe/game.ts` | **Reglas puras del juego:** crear partida, validar y aplicar un movimiento, detectar ganador o empate. No sabe nada de sockets. |
	| `frontend/vite.config.ts` | Proxy de desarrollo: reenvía `/ws` (con `ws: true`) y `/api` al contenedor `backend`. |
	| `frontend/src/components/useTicTacToe.ts` | Hook de React que abre el WebSocket, recibe mensajes y expone `play()` y `reset()`. |
	| `frontend/src/components/Tictactoe.tsx` | Pinta el estado recibido (mensaje de turno, tablero, botón de reinicio). |
	| `frontend/src/components/Board.tsx`, `Square.tsx` | Componentes visuales. No saben nada de WebSockets. |
	| `frontend/src/pages/TicTacToePage.tsx` | Lee el nombre de la sala de la URL (`/tictactoe/:roomId`). |
	| `frontend/src/App.tsx` | Define las rutas `/tictactoe` y `/tictactoe/:roomId`. |
	| `backend/package.json` | Dependencias `ws` (servidor WebSocket) y `@types/ws` (tipos de TypeScript). |

	**Separación de responsabilidades:** `game.ts` (reglas) está separado de `server.ts` (red). Si mañana cambiásemos WebSocket por otra tecnología, las reglas no se tocarían, y se pueden probar sin abrir ninguna conexión.

	---

	## 5. El camino de una conexión, de principio a fin

	```mermaid
	sequenceDiagram
		autonumber
		participant N as Navegador (React)
		participant V as Vite :5173 (proxy)
		participant H as http.Server :3000
		participant W as WebSocketServer (ws)
		participant R as rooms (Map en memoria)

		N->>V: GET /ws/tictactoe?room=demo<br/>Upgrade: websocket
		V->>H: misma petición (proxy ws: true)
		H->>W: evento 'upgrade'
		W->>W: shouldHandle(): ¿path == /ws/tictactoe?
		W-->>N: 101 Switching Protocols
		W->>W: emite 'connection' (socket, req)
		W->>R: getRoom("demo") (la crea si no existe)
		W->>W: asigna X, O o espectador
		W-->>N: {"type":"assigned","symbol":"X"}
		W-->>N: {"type":"state", ...} (a toda la sala)
		Note over N: onmessage → setSymbol / setState → React re-renderiza
	```

	Paso a paso:

	1. **El usuario abre** `http://localhost:5173/tictactoe/demo`. React Router monta `TicTacToePage`, que saca `roomId = "demo"` de la URL y renderiza `<TicTacToe roomId="demo" />`.
	2. **El hook `useTicTacToe`** ejecuta su `useEffect` y hace `new WebSocket("ws://localhost:5173/ws/tictactoe?room=demo")`. El navegador envía la petición HTTP de upgrade.
	3. **Vite** (el servidor de desarrollo del frontend) ve que la ruta empieza por `/ws` y, gracias a `ws: true` en `vite.config.ts`, reenvía el upgrade a `ws://backend:3000`. `backend` es el nombre del servicio en `docker-compose.yml`, que Docker resuelve dentro de su red interna.
	4. **Node** recibe la petición en el `http.Server` que devolvió `app.listen(...)`. Express no gestiona los upgrades: el servidor HTTP emite el evento `upgrade`, que escucha la librería `ws`.
	5. **`ws`** comprueba la ruta, completa el handshake (`101`) y emite el evento `connection` con dos argumentos: el `socket` (la conexión con ese navegador concreto) y `req` (la petición HTTP original, de donde sacamos `?room=`).
	6. **Nuestro código** (`server.ts:63` en adelante) busca o crea la sala, asigna un rol, envía `assigned` solo a ese socket y después hace `broadcastState`, para que **todos** los de la sala se enteren de que ha entrado alguien.
	7. **En el navegador** salta `onmessage`, que actualiza el estado de React y vuelve a pintar el componente.

	### ¿Por qué hay un proxy?

	El navegador se conecta a `localhost:5173` (el mismo origen que la página), no directamente a `localhost:3000`. Ventajas:

	- El frontend no necesita saber en qué puerto ni en qué máquina está el backend: usa rutas relativas (`window.location.host`).
	- No hay problemas de *origen cruzado*.
	- Dentro de Docker, el backend se llama `backend`, un nombre que el navegador del usuario no podría resolver. El que lo resuelve es Vite, que corre dentro de Docker.

	Ojo: el proxy de Vite **solo existe en desarrollo** (`npm run dev`). En producción haría falta otro componente (por ejemplo nginx) que hiciera lo mismo.

	---

	## 6. El backend, línea a línea

	### 6.1 Montaje del servidor (`backend/src/index.ts`)

	```ts
	const server = app.listen(port, () => { ... });   // línea 15
	attachTicTacToe(server);                           // línea 19
	```

	`app.listen()` de Express devuelve un `http.Server` de Node. Se lo pasamos a `ws` para que **comparta el mismo puerto 3000**: las peticiones normales (`/api/...`) las atiende Express y los upgrades a WebSocket los atiende `ws`.

	### 6.2 Estructuras de datos (`server.ts:8-15`)

	```ts
	interface Room {
	game: GameState;                              // tablero, turno, ganador, línea ganadora, empate
	players: Record<Player, WebSocket | null>;    // { X: socket | null, O: socket | null }
	spectators: Set<WebSocket>;                   // el resto de conexiones
	}

	const rooms = new Map<string, Room>();          // nombreSala → Room
	```

	- `rooms` es una variable a nivel de módulo: **vive mientras viva el proceso de Node**. Es "el tablero en memoria".
	- Guardamos **el objeto socket** de cada jugador. Esa es la clave del multijugador: para "hablar" con un jugador basta con llamar a `socket.send(...)` sobre su socket.
	- `players.X === null` significa que el hueco de X está libre.

	### 6.3 `getRoom(id)` (`server.ts:17-28`)

	Si la sala existe la devuelve, y si no la crea con un tablero vacío (`createGame()`) y sin jugadores. Así las salas se crean **bajo demanda**: no hace falta ningún paso previo de "crear sala", basta con inventarse un nombre en la URL.

	### 6.4 `send(socket, message)` (`server.ts:30-34`)

	```ts
	if (socket.readyState === WebSocket.OPEN) {
	socket.send(JSON.stringify(message));
	}
	```

	- Convierte el objeto a texto JSON y lo envía como frame de texto.
	- Antes comprueba que el socket esté `OPEN`. Un socket puede estar en `CONNECTING`, `OPEN`, `CLOSING` o `CLOSED`, y enviar a uno que se está cerrando daría error.

	### 6.5 `broadcastState(roomId, room)` (`server.ts:36-46`): el corazón del multijugador

	```ts
	const message = {
	type: "state",
	room: roomId,
	...room.game,                                   // board, turn, winner, winningLine, draw
	players: { X: room.players.X !== null, O: room.players.O !== null },
	};
	for (const socket of [room.players.X, room.players.O, ...room.spectators]) {
	if (socket) send(socket, message);
	}
	```

	- Construye **un único mensaje con el estado completo** y lo envía a todos los sockets de la sala.
	- `players` **no** envía los sockets (no se pueden serializar y no le importan al cliente). Solo indica `true/false` para que el cliente sepa si falta un rival.
	- **Decisión de diseño: estado completo y no "diffs".** El tablero tiene 9 casillas, así que mandarlo entero cuesta casi nada. A cambio, cualquier cliente (incluido uno que acaba de entrar o reconectarse) queda sincronizado con un solo mensaje, sin tener que reconstruir un historial de jugadas.

	### 6.6 `parseMessage(raw)` (`server.ts:48-58`): no fiarse del cliente

	```ts
	const data: unknown = JSON.parse(raw);            // dentro de try/catch
	if (typeof data !== "object" || data === null) return null;
	const { type, index } = data as Record<string, unknown>;
	if (typeof type !== "string") return null;
	```

	Cualquiera puede abrir un WebSocket contra nuestro servidor y mandarle **lo que quiera**, desde la consola del navegador o con un script. Por eso:

	- `JSON.parse` va dentro de `try/catch`: un texto que no es JSON no tumba el servidor.
	- El resultado se trata como `unknown` y se comprueba su forma antes de usarlo.
	- Si algo no cuadra, el servidor responde `{"type":"error","message":"Mensaje inválido"}`.

	### 6.7 Evento `connection` (`server.ts:63-78`)

	```ts
	wss.on("connection", (socket, req) => {
	const url = new URL(req.url ?? "", "http://localhost");
	let roomId = url.searchParams.get("room")?.trim().slice(0, 64) ?? "";
	if (roomId === "") roomId = "default";
	const room = getRoom(roomId);

	let symbol: Player | null = null;
	if (room.players.X === null) symbol = "X";
	else if (room.players.O === null) symbol = "O";

	if (symbol) room.players[symbol] = socket;
	else room.spectators.add(socket);

	send(socket, { type: "assigned", symbol });
	broadcastState(roomId, room);
	...
	```

	- **Nombre de sala:** se lee del query string de la URL del handshake. Se recorta a 64 caracteres para que nadie cree claves gigantes en el `Map`, y si viene vacío se usa `"default"`.
	- **Asignación de rol:** el primero en llegar a un hueco libre se lo queda. Primero se mira X y luego O. Si los dos están ocupados, es espectador.
	- **`symbol` es una variable local de este callback.** Cada conexión ejecuta su propio callback de `connection`, así que **cada socket tiene su propio `symbol`**, que recuerdan sus handlers `message` y `close` (es un **closure**). Así sabe el servidor quién está moviendo: **el servidor no se fía de ningún campo "soy X" que mande el cliente.** La identidad del jugador la da la conexión por la que llega el mensaje, no su contenido. Un jugador no puede mover por el otro porque no tiene su socket.

	### 6.8 Evento `message` (`server.ts:80-109`)

	```ts
	socket.on("message", (raw) => {
	const text = Array.isArray(raw)
		? Buffer.concat(raw).toString("utf-8")
		: new TextDecoder().decode(raw);
	const message = parseMessage(text);
	...
	if (message.type === "move") {
		if (!symbol) → error "Eres espectador"
		const error = applyMove(room.game, symbol, Number(message.index));
		if (error) → send(socket, {type:"error", message: error})   // SOLO a quien se equivocó
		else      → broadcastState(roomId, room)                    // a TODA la sala
	} else if (message.type === "reset") {
		if (!symbol) → error "Eres espectador"
		room.game = createGame();
		broadcastState(roomId, room);
	}
	});
	```

	- **Decodificar:** `ws` entrega los datos crudos (`Buffer`, `ArrayBuffer` o un array de `Buffer` si el mensaje llegó fragmentado). Lo pasamos a texto UTF-8 antes de parsear el JSON.
	- **Patrón clave:** los errores van **solo al emisor** (`send`) y los cambios válidos van **a todos** (`broadcastState`). El rival nunca se entera de tus intentos fallidos.
	- `Number(message.index)`: el índice llega como `unknown`. Se convierte a número y `applyMove` comprueba con `Number.isInteger` que esté entre 0 y 8.
	- Un `type` desconocido se ignora sin más.

	### 6.9 Las reglas: `applyMove` (`game.ts:47-70`)

	Orden de las comprobaciones (cada una devuelve un mensaje de error en español):

	1. ¿La partida ya terminó? → `"La partida ha terminado"`
	2. ¿Es el turno de este jugador? → `"No es tu turno"`
	3. ¿El índice es un entero entre 0 y 8? → `"Casilla inválida"`
	4. ¿La casilla está libre? → `"Casilla ocupada"`

	Si todo es correcto: coloca la ficha y mira las 8 líneas ganadoras (`LINES`). Si alguna está completa, marca `winner` y `winningLine`. Si no queda ninguna casilla vacía, marca `draw`. En cualquier otro caso cambia el turno. **El turno solo cambia si la partida sigue**, así que cuando alguien gana, `turn` se queda con el ganador.

	Esta función **modifica `room.game` directamente** (mutación). Como `rooms` guarda una referencia a ese objeto, el cambio queda guardado en memoria sin hacer nada más.

	### 6.10 Evento `close` (`server.ts:111-119`)

	```ts
	socket.on("close", () => {
	if (symbol && room.players[symbol] === socket) room.players[symbol] = null;
	room.spectators.delete(socket);
	broadcastState(roomId, room);
	});
	```

	- Se dispara cuando el navegador cierra la conexión: pestaña cerrada, recarga, navegación a otra página o `socket.close()` desde React.
	- Libera el hueco del jugador. La comprobación `room.players[symbol] === socket` asegura que solo se libera si ese hueco sigue siendo de **este** socket.
	- **No borra la sala ni el tablero.** Por eso, al volver a entrar, la partida sigue donde estaba.
	- Hace broadcast para que el rival vea "Esperando a otro jugador…".

	---

	## 7. El frontend, línea a línea

	### 7.1 `useTicTacToe(roomId)` (`frontend/src/components/useTicTacToe.ts`)

	Es un **custom hook**: encapsula toda la lógica de red para que el componente visual no tenga que saber nada de WebSockets.

	**Estado que mantiene:**

	| Variable | Qué guarda |
	| --- | --- |
	| `socketRef` (`useRef`) | El objeto `WebSocket`. Es un `ref` y no un `state` porque cambiarlo no debe provocar un re-render. Solo hace falta para poder llamar a `send`. |
	| `state` | El último mensaje `state` recibido del servidor (tablero, turno…). `null` hasta que llega el primero. |
	| `symbol` | `"X"`, `"O"` o `null` (espectador), según el mensaje `assigned`. |
	| `status` | `"connecting"`, `"open"` o `"closed"`. |
	| `error` | El último error que mandó el servidor. Se borra al recibir un `state` nuevo. |

	**El `useEffect` (líneas 31-59):**

	```ts
	useEffect(() => {
	const protocol = window.location.protocol === "https:" ? "wss" : "ws";
	const url = `${protocol}://${window.location.host}/ws/tictactoe?room=${encodeURIComponent(roomId)}`;
	const socket = new WebSocket(url);
	socketRef.current = socket;

	socket.onopen    = () => setStatus("open");
	socket.onclose   = () => setStatus("closed");
	socket.onmessage = (event) => {
		const message = JSON.parse(event.data);
		if (message.type === "state")         { setState(message); setError(null); }
		else if (message.type === "assigned") { setSymbol(message.symbol); }
		else                                  { setError(message.message); }
	};

	return () => { socket.close(); socketRef.current = null; };   // limpieza
	}, [roomId]);
	```

	- `encodeURIComponent(roomId)`: evita que un nombre de sala con espacios, `&` o `?` rompa la URL.
	- `window.location.host`: conecta al mismo host y puerto de la página, que es donde está el proxy.
	- **La función de limpieza (`return () => ...`)** es fundamental: React la ejecuta cuando el componente se desmonta (sales de la página) o cuando cambia `roomId`. Cierra el socket, el servidor recibe `close` y libera tu hueco. Sin ella quedarían conexiones "fantasma" ocupando el puesto de X u O.
	- `[roomId]`: el efecto solo se repite si cambia la sala.

	**`play` y `reset` (líneas 61-79):** solo envían un JSON por el socket si está `OPEN`. **No modifican el estado local.** El tablero se actualiza cuando vuelve el `state` del servidor. Es decir, el cliente **no hace "predicción optimista"**: la ficha aparece cuando el servidor la confirma, que en local es prácticamente instantáneo.

	### 7.2 `TicTacToe.tsx`: interfaz derivada del estado del servidor

	- Si `status === "closed"` → muestra "Conexión perdida con el servidor."
	- Si todavía no hay `state` → muestra "Conectando…"
	- `waitingForRival = !state.players.X || !state.players.O`
	- `isMyTurn = symbol === state.turn`
	- El mensaje de cabecera se **calcula** a partir de esas variables: ganador, empate, esperando rival, tu turno o turno del otro.
	- `handlePlay` no envía nada si no es tu turno o falta rival. Esto es **solo una comodidad de interfaz** (evita mensajes inútiles): **la seguridad real está en el servidor**, que vuelve a comprobarlo todo.
	- El botón "Reiniciar partida" solo se muestra a jugadores, no a espectadores. El servidor también lo bloquea.

	### 7.3 `TicTacToePage.tsx`

	```tsx
	const { roomId = "default" } = useParams();
	return <TicTacToe key={roomId} roomId={roomId} />;
	```

	`key={roomId}` hace que, al cambiar de sala, React **destruya y cree de nuevo** el componente. Así se borra el estado anterior (tablero viejo, símbolo viejo) y no se mezclan las salas.

	---

	## 8. El protocolo de mensajes de la aplicación

	WebSocket solo transporta texto: el **formato** de los mensajes lo hemos definido nosotros. Todos son JSON con un campo `type` que indica de qué mensaje se trata.

	### Cliente → Servidor

	| `type` | Campos | Efecto |
	| --- | --- | --- |
	| `move` | `index`: 0..8 | Intentar poner tu ficha en esa casilla. |
	| `reset` | — | Vaciar el tablero (solo jugadores). |

	### Servidor → Cliente

	| `type` | Campos | ¿A quién? | Cuándo |
	| --- | --- | --- | --- |
	| `assigned` | `symbol`: `"X"` \| `"O"` \| `null` | Solo al que se conecta | Justo al conectarse. |
	| `state` | `room`, `board`, `turn`, `winner`, `winningLine`, `draw`, `players` | **A toda la sala** | Al conectarse o desconectarse alguien, tras un movimiento válido y tras un reset. |
	| `error` | `message` | Solo al que provocó el error | Movimiento inválido, espectador intentando jugar o JSON mal formado. |

	Ejemplo real de `state`:

	```json
	{
	"type": "state",
	"room": "demo",
	"board": ["X", "X", "X", "O", "O", null, null, null, null],
	"turn": "X",
	"winner": "X",
	"winningLine": [0, 1, 2],
	"draw": false,
	"players": { "X": true, "O": true }
	}
	```

	Numeración de casillas:

	```
	0 | 1 | 2
	---+---+---
	3 | 4 | 5
	---+---+---
	6 | 7 | 8
	```

	Casilla `i` → fila `Math.floor(i / 3)`, columna `i % 3`. `Board.tsx` usa justo esa fórmula para colocar la línea ganadora.

	---

	## 9. Escenarios completos

	### 9.1 Dos jugadores entran y X mueve

	```mermaid
	sequenceDiagram
		participant A as Navegador A
		participant S as Servidor
		participant B as Navegador B

		A->>S: conecta ?room=demo
		S-->>A: assigned {symbol: "X"}
		S-->>A: state {players: {X:true, O:false}}
		Note over A: "Esperando a otro jugador…"

		B->>S: conecta ?room=demo
		S-->>B: assigned {symbol: "O"}
		S-->>A: state {players: {X:true, O:true}}
		S-->>B: state {players: {X:true, O:true}}
		Note over A: "Tu turno"
		Note over B: "Turno de: X"

		A->>S: move {index: 4}
		Note over S: applyMove(game, "X", 4) → OK
		S-->>A: state {board[4]="X", turn:"O"}
		S-->>B: state {board[4]="X", turn:"O"}
	```

	### 9.2 Movimiento no permitido

	```mermaid
	sequenceDiagram
		participant A as Navegador A (X)
		participant S as Servidor
		participant B as Navegador B (O)

		B->>S: move {index: 0}   (no es su turno)
		Note over S: applyMove → "No es tu turno"
		S-->>B: error {message: "No es tu turno"}
		Note over A: A no recibe nada, su pantalla no cambia
	```

	(En la interfaz normal B no puede llegar a enviar esto, porque `handlePlay` lo bloquea, pero sí podría hacerlo desde la consola del navegador o con un script. Por eso el servidor lo comprueba.)

	### 9.3 Victoria

	Cuando un `move` completa una línea, `applyMove` rellena `winner` y `winningLine`. El broadcast lleva esos campos y cada cliente muestra "¡Ha ganado X!" y dibuja la línea verde. Cualquier `move` posterior devuelve `"La partida ha terminado"` hasta que alguien envía `reset`.

	### 9.4 Desconexión y reconexión: el tablero en memoria

	```mermaid
	sequenceDiagram
		participant A as Navegador A (X)
		participant S as Servidor
		participant R as rooms (Map)
		participant B as Navegador B (O)

		Note over R: "demo": tablero con 5 fichas
		A--xS: cierra la pestaña (frame Close)
		S->>R: players.X = null (el tablero NO se toca)
		S-->>B: state {players: {X:false, O:true}}
		Note over B: "Esperando a otro jugador…"

		A->>S: vuelve a abrir /tictactoe/demo
		S->>R: getRoom("demo") → la sala existe
		S-->>A: assigned {symbol: "X"} (el hueco libre)
		S-->>A: state {mismo tablero con 5 fichas}
		S-->>B: state {players: {X:true, O:true}}
	```

	Este comportamiento está comprobado con un script de prueba: tras jugar X, X, X / O, O y desconectar a todos, un cliente nuevo recibió el rol X y el tablero `X,X,X,O,O,,,,` intacto.

	**Matiz importante:** al reconectar no se "recupera" tu símbolo: te toca **el primer hueco libre**. Si eras O y X también está libre, vuelves como X. No hay identidad de usuario ligada a la partida (ver [limitaciones](#12-limitaciones-conocidas-y-cómo-se-mejorarían)).

	### 9.5 Un tercero entra

	Recibe `assigned {symbol: null}` y queda en `spectators`. Recibe todos los `state` en directo, pero sus `move` y `reset` se rechazan con `"Eres espectador"`. **No pasa a ser jugador automáticamente** si uno se va: el hueco lo ocupa la siguiente **conexión nueva**.

	---

	## 10. Concurrencia: por qué no hay condiciones de carrera

	Pregunta típica: *"¿Y si los dos jugadores pulsan a la vez?"*

	- Node.js ejecuta tu JavaScript en **un único hilo** con un *event loop*. Los handlers `message` de los distintos sockets **nunca se ejecutan a la vez**: uno termina entero antes de que empiece el siguiente.
	- `applyMove` es **síncrona** (no tiene `await`). Comprobar el turno, poner la ficha y cambiar el turno ocurre "de golpe", sin que ningún otro mensaje se cuele en medio.
	- Por tanto, si llegan dos `move` "simultáneos", el servidor los procesa en orden. El primero se aplica y cambia el turno, y el segundo encuentra que ya no es el turno de ese jugador (o que la casilla está ocupada) y recibe un error.
	- Dentro de una misma conexión, TCP garantiza que los mensajes llegan en el orden en que se enviaron.

	No hacen falta locks ni mutex porque el estado solo lo toca un hilo.

	---

	## 11. Preguntas típicas de la defensa

	**¿Qué es un WebSocket y en qué se diferencia de HTTP?**
	Es un protocolo de comunicación **bidireccional y persistente** sobre una única conexión TCP. HTTP es petición-respuesta y siempre lo inicia el cliente. Con WebSocket, después de un handshake HTTP inicial (`101 Switching Protocols`), cliente y servidor pueden enviarse mensajes en cualquier momento.

	**¿Por qué WebSocket y no polling?**
	Por latencia y eficiencia. Con polling, el rival tardaría hasta un intervalo completo en ver tu movimiento, y habría peticiones constantes aunque no pasara nada. Con WebSocket el servidor empuja el cambio en el instante en que ocurre.

	**¿Qué librería usáis y por qué?**
	En el servidor, `ws`: la librería de WebSocket más usada en Node, ligera, que implementa el estándar sin añadir un protocolo propio. En el cliente, la API nativa `WebSocket` del navegador, sin ninguna librería. A diferencia de Socket.IO, no tenemos salas, reconexión ni eventos con nombre ya hechos, así que los hemos implementado nosotros (las salas son un `Map` y los "eventos" son el campo `type`).

	**¿Cómo comparte puerto con Express?**
	`app.listen()` devuelve un `http.Server`. Se lo pasamos a `new WebSocketServer({ server, path })`. `ws` escucha el evento `upgrade` de ese servidor: las peticiones HTTP normales van a Express y los upgrades a `/ws/tictactoe` van a `ws`.

	**¿Dónde está el tablero?**
	En memoria, en el `Map` `rooms` de `backend/src/tictactoe/server.ts`. Cada entrada es una sala con su `GameState`. Sobrevive a recargas y desconexiones de los clientes, pero **no** a un reinicio del backend.

	**¿Cómo sabe el servidor quién es X y quién es O?**
	Al conectarse, cada socket recibe un rol que se guarda en la variable `symbol` del closure de su callback `connection`. Cuando llega un `move` por ese socket, el servidor usa ese `symbol`. El cliente nunca dice "soy X": la identidad la determina la conexión, no el contenido del mensaje.

	**¿Se puede hacer trampa?**
	Desde el cliente no: el servidor valida turno, rango del índice, casilla libre y fin de partida, y los espectadores no pueden mover. El cliente solo envía intenciones. Lo que sí se puede es entrar en una sala ajena si conoces su nombre, porque no hay autenticación (ver limitaciones).

	**¿Cómo se entera el otro jugador de mi movimiento?**
	Tras un movimiento válido, `broadcastState` recorre los sockets de la sala (X, O y espectadores) y envía a cada uno el estado completo. En su navegador salta `onmessage`, se hace `setState`, y React vuelve a pintar el tablero.

	**¿Por qué mandáis el estado completo y no solo la jugada?**
	Porque es diminuto (9 casillas) y simplifica muchísimo: un cliente que entra a mitad o se reconecta queda sincronizado con un único mensaje. No hay que reconstruir un historial ni arriesgarse a perder una jugada y desincronizarse.

	**¿Qué pasa si se cae la conexión?**
	El servidor recibe `close`, libera el hueco y avisa al resto ("Esperando a otro jugador…"). El tablero se queda. El cliente pasa a `status = "closed"` y muestra "Conexión perdida". Para volver hay que recargar, porque no hay reconexión automática.

	**¿Qué pasa si los dos mueven a la vez?**
	No hay carrera posible: Node procesa los mensajes uno a uno en un único hilo y `applyMove` es síncrona. El segundo recibe "No es tu turno" o "Casilla ocupada".

	**¿Para qué sirve el proxy de Vite?**
	Para que el navegador se conecte al mismo origen que la página (`localhost:5173/ws/...`) y Vite lo reenvíe al contenedor `backend:3000`. Así no hay que fijar puertos en el frontend ni resolver nombres internos de Docker desde el navegador. Solo existe en desarrollo.

	**¿Por qué el socket se guarda en `useRef` y no en `useState`?**
	Porque no forma parte de lo que se pinta: cambiarlo no debe provocar un re-render. Solo lo necesitamos para llamar a `send()` desde `play` y `reset`.

	**¿Para qué sirve el `return` del `useEffect`?**
	Es la limpieza: cierra el socket al salir de la página o cambiar de sala. Sin ella quedarían conexiones abiertas ocupando el hueco de X u O en el servidor.

	**¿Qué diferencia hay entre `ws://` y `wss://`?**
	La misma que entre `http` y `https`: `wss` va cifrado con TLS. El cliente elige automáticamente según el protocolo de la página, porque desde una página `https` el navegador no permite abrir `ws://`.

	---

	## 12. Limitaciones conocidas (y cómo se mejorarían)

	Conviene conocerlas antes de que te las señalen. Ninguna rompe el juego, pero son preguntas probables.

	| Limitación | Consecuencia | Mejora posible |
	| --- | --- | --- |
	| **Sin persistencia:** todo está en un `Map` en RAM. | Un reinicio del backend (incluido `tsx watch` al guardar un fichero del backend) borra todas las partidas. | Guardar `GameState` en una base de datos o en Redis. |
	| **Las salas nunca se borran.** | En un servidor con mucho tráfico, la memoria crecería indefinidamente. | Borrar la sala cuando se queda sin nadie, o tras N minutos vacía. |
	| **Sin autenticación:** el rol depende del orden de conexión. | Cualquiera que conozca el nombre de la sala puede ocupar un hueco libre. Al reconectar no recuperas necesariamente tu símbolo. | Enviar un token (JWT o cookie de sesión) en el handshake, validarlo en `connection` y asociar X/O a un usuario, no a un socket. |
	| **Sin heartbeat (ping/pong).** | Si un cliente desaparece sin cerrar bien (se corta el wifi, se suspende el portátil), el servidor puede tardar en detectar el `close` y el hueco sigue ocupado mientras tanto. | El patrón estándar de `ws`: `setInterval` que hace `socket.ping()` y cierra con `terminate()` los sockets que no respondan con `pong`. |
	| **Sin reconexión automática en el cliente.** | Si se cae la conexión hay que recargar la página. | En `onclose`, reintentar `new WebSocket(...)` con espera creciente (*backoff*). |
	| **Un segundo jugador puede entrar en el mismo navegador.** | Dos pestañas del mismo usuario ocupan X y O. Es útil para probar, pero no impide jugar contra uno mismo. | Ligado a la autenticación: un usuario, un hueco. |
	| **Cualquier jugador puede reiniciar en cualquier momento.** | Un jugador que va perdiendo puede vaciar el tablero. | Pedir confirmación al rival o permitir el reinicio solo al terminar la partida. |
	| **`maxPayload` por defecto de `ws` (100 MiB).** | Un cliente malicioso podría enviar mensajes enormes. | `new WebSocketServer({ server, path, maxPayload: 1024 })`, ya que nuestros mensajes ocupan unos pocos bytes. |
	| **Sin TLS en el backend.** | En desarrollo es `ws://`. El subject de ft_transcendence exige HTTPS, y con él `wss://`. | Poner un proxy inverso con TLS (por ejemplo nginx) delante. El cliente ya usa `wss` automáticamente si la página va por `https`. |
	| **React `StrictMode` en desarrollo** (`main.tsx`). | En desarrollo React monta, desmonta y vuelve a montar los componentes, así que el `useEffect` abre un socket, lo cierra y abre otro. En la consola puede aparecer un aviso de "WebSocket closed before the connection is established", y el servidor puede ver una conexión fugaz. Por eso, en algún caso raro, el primer jugador podría recibir O en vez de X. En producción no pasa. | Es el comportamiento esperado de StrictMode: la limpieza del `useEffect` está precisamente para que esto no deje conexiones colgadas. |
	| **`/about` usa la sala `default`.** | `/about` y `/tictactoe` comparten partida. | Que `/about` vuelva a su contenido original, o darle una sala propia. |

	---

	## 13. Cómo demostrarlo en directo

	1. `make re` (reconstruye las imágenes para que el backend tenga instalada `ws`).
	2. Abre `http://localhost:5173/tictactoe/defensa` en dos ventanas, o en dos navegadores distintos. La primera dirá "Juegas con X" y la segunda "Juegas con O".
	3. **Ver los mensajes en crudo:** DevTools (F12) → pestaña **Network** → filtro **WS** → haz clic en la conexión `tictactoe?room=defensa` → pestaña **Messages**. Verás en verde/rojo (enviados/recibidos) cada `move`, `assigned`, `state` y `error` en tiempo real. En la pestaña **Headers** verás el handshake con `101 Switching Protocols`.
	4. **Demostrar que el servidor valida:** en la consola de la ventana de O, cuando no es su turno, abre un socket a mano y manda un movimiento:
	```js
	const s = new WebSocket(`ws://${location.host}/ws/tictactoe?room=defensa`);
	s.onmessage = (e) => console.log(e.data);
	```
	Este socket entra como **espectador** (X y O ya están ocupados). Si haces `s.send(JSON.stringify({ type: "move", index: 0 }))`, responde `{"type":"error","message":"Eres espectador"}`. Es la prueba de que la identidad la da la conexión y no el mensaje.
	5. **Demostrar el tablero en memoria:** juega un par de movimientos, cierra una de las ventanas (la otra muestra "Esperando a otro jugador…") y vuelve a abrir la URL. El tablero sigue igual.
	6. **Demostrar que es memoria y no disco:** guarda cualquier fichero de `backend/src` (o ejecuta `docker restart backend`) y recarga: el tablero aparece vacío, porque el proceso se reinició y el `Map` se perdió.
