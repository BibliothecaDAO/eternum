const SCREENS = { games: "Games", deploys: "Deploys", chat: "Chat", audit: "Audit" };
const state = {
  screen: "games",
  environment: "",
  origin: "",
  other: null,
  phases: [],
  room: null,
  removalLimit: 0,
  player: null,
};

const $ = (selector) => document.querySelector(selector);
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const when = (value) => (value ? new Date(value).toISOString().replace("T", " ").slice(0, 16) : "—");

async function api(method, path, body) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  return { ok: response.ok, status: response.status, data };
}

/** A screen part that failed to read shows its reason in place, never an empty table that looks fine. */
const failed = (part, columns) =>
  part.ok ? null : `<tr><td colspan="${columns}" class="error">Could not read: ${esc(part.error)}</td></tr>`;

function renderGames(view) {
  state.origin = view.origin;
  const status = view.status;
  $("#checked").textContent = status.ok ? `checked ${when(status.value.checkedAt * 1000)} UTC` : "";
  $("#status").innerHTML = status.ok
    ? status.value.components
        .map(
          (probe) =>
            `<span class="probe"><span class="dot ${esc(probe.status)}"></span>${esc(probe.name)}` +
            `<small>${probe.latency_ms === null ? esc(probe.status) : `${probe.latency_ms} ms`}</small></span>`,
        )
        .join("")
    : `<span class="error">Status: ${esc(status.error)}</span>`;

  const phases = view.calendar.ok ? view.calendar.value : [];
  state.phases = phases;
  $("#calendar").innerHTML =
    failed(view.calendar, 3) ??
    (() => {
      const phase = phases.find((entry) => entry.phase === "frontier");
      return `<tr><td>Frontier</td><td class="quiet-cell">${
        phase ? `Season ${phase.season} · ${when(phase.startsAt)} → ${when(phase.endsAt)}` : "Not set"
      }</td><td class="end"><button class="quiet" data-phase="frontier">${phase ? "Edit" : "Set"}</button></td></tr>`;
    })();

  $("#slots").innerHTML =
    failed(view.slots, 3) ??
    (view.slots.value.length
      ? view.slots.value
          .map(
            (slot) =>
              `<tr><td>${esc(slot.name)}</td><td><span class="state ${slot.closed ? "complete" : "open"}">${
                slot.closed ? "closed" : "open"
              }</span></td><td class="end">${
                slot.closed ? "" : `<button class="quiet" data-refund="${esc(slot.name)}">Refund</button>`
              }</td></tr>`,
          )
          .join("")
      : `<tr><td class="quiet-cell">No slots.</td></tr>`);

  $("#runs").innerHTML =
    failed(view.runs, 5) ??
    (view.runs.value.length
      ? view.runs.value
          .map((run) => {
            const kind = run.kind === "result" ? "results" : "runs";
            const actions = [
              run.recovery?.canContinue
                ? `<button class="quiet" data-run="${kind}/${esc(run.environment)}/${esc(run.gameName)}/continue">Continue</button>`
                : "",
              run.recovery?.canDelete
                ? `<button class="quiet" data-run="runs/${esc(run.environment)}/${esc(run.gameName)}/delete">Delete</button>`
                : "",
            ].join("");
            return `<tr><td>${esc(run.gameName)}${run.kind === "result" ? ' <small class="note">result</small>' : ""}</td><td class="quiet-cell">${esc(
              run.environment.replace("madara.", ""),
            )}</td><td><span class="state ${esc(run.status)}">${esc(run.status)}</span></td><td class="wide">${esc(
              run.artifacts?.gameId ?? "—",
            )}</td><td class="end">${actions}</td></tr>`;
          })
          .join("")
      : `<tr><td class="quiet-cell" colspan="5">No games yet.</td></tr>`);
}

function renderDeploys(view) {
  const row = (label, part, show) =>
    `<tr><td>${label}</td><td>${part.ok ? show(part.value) : `<span class="error">${esc(part.error)}</span>`}</td></tr>`;
  $("#running").innerHTML = [
    row("Workers (launch service)", view.workers, (value) => `<code>${esc(value.revision || value.version)}</code>`),
    row("Client", view.client, (value) => `<code>${esc(value)}</code>`),
    row("Shards", view.shards, (shards) =>
      shards.length
        ? shards
            .map((shard) => `<code>${esc(shard.chainId)}</code> <span class="note">${esc(shard.url)}</span>`)
            .join("<br>")
        : "none listed",
    ),
  ].join("");
  $("#commands").innerHTML = [
    ["Shard box", view.commands.box],
    ["Workers and client", view.commands.cloudflare],
  ]
    .map(([label, command]) => `<div class="command"><b>${label}</b><pre>${esc(command)}</pre></div>`)
    .join("");
}

const account = (realmsId) =>
  `<code title="${esc(realmsId)}">${esc(realmsId.slice(0, 8))}…${esc(realmsId.slice(-4))}</code>`;
const duration = (hours) => (hours < 48 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${hours / 24} days`);

function renderChat({ rooms, room, timedOut, timeoutHours, removalLimit }) {
  if (room.ok) state.room = room.value.id;
  state.removalLimit = removalLimit;
  const listed = rooms.ok ? rooms.value : [];
  const choices =
    !state.room || listed.some(({ id }) => id === state.room)
      ? listed
      : [...listed, { id: state.room, name: state.room }];
  $("#chat-room").innerHTML = choices
    .map(({ id, name }) => `<option value="${esc(id)}"${id === state.room ? " selected" : ""}>${esc(name)}</option>`)
    .join("");
  if ($("#player-hours").length === 0)
    $("#player-hours").innerHTML = timeoutHours
      .map((hours) => `<option value="${hours}"${hours === 24 ? " selected" : ""}>${duration(hours)}</option>`)
      .join("");
  $("#timed-out").innerHTML =
    failed(timedOut, 3) ??
    (timedOut.value
      .map(
        ({ realmsId, name, until }) =>
          `<tr><td>${esc(name ?? "Unnamed")} ${account(realmsId)}</td><td class="quiet-cell">until ${when(until)} UTC</td><td class="end"><button class="quiet" data-lift="${esc(realmsId)}" data-name="${esc(name ?? "Unnamed")}">Lift</button></td></tr>`,
      )
      .join("") ||
      `<tr><td class="quiet-cell">No one is timed out.</td></tr>`);
  $("#chat-messages").innerHTML =
    (rooms.ok ? "" : failed(rooms, 4)) +
    (failed(room, 4) ??
      (room.value.messages
        .map(
          ({ id, realmsId, name, text, at }) =>
            `<tr><td class="quiet-cell">${when(at)}</td><td>${esc(name ?? "Unnamed")}<br>${account(realmsId)}</td><td class="said">${esc(text)}</td><td class="end"><button class="quiet" data-message="${esc(id)}">Delete</button><button class="quiet" data-player="${esc(realmsId)}" data-name="${esc(name ?? "Unnamed")}">Player</button></td></tr>`,
        )
        .join("") ||
        `<tr><td class="quiet-cell" colspan="4">No messages.</td></tr>`));
}

function openPlayer(realmsId, name) {
  state.player = { realmsId, room: state.room };
  $("#player-name").textContent = name;
  $("#player-account").textContent = realmsId;
  $("#player-done").textContent = "";
  $("#player-error").hidden = true;
  $("#player-dialog").showModal();
}

async function actOnPlayer(player, verb, body, told) {
  const { ok, status, data } = await api("POST", `/api/actions/chat/${verb}`, { realmsId: player.realmsId, ...body });
  if (player === state.player) {
    $("#player-error").hidden = ok;
    $("#player-error").textContent = ok ? "" : (data.error ?? `Refused (${status})`);
    if (ok) $("#player-done").textContent = told(data);
  }
  if (!ok) return null;
  await load();
  return data;
}

const timePlayerOut = (player) =>
  actOnPlayer(
    player,
    "time-out",
    { hours: Number($("#player-hours").value) },
    ({ until }) => `Timed out until ${when(until)} UTC.`,
  );

async function removePlayerMessages(player) {
  const { room } = player;
  let deleted = 0;
  let isMore = true;
  while (isMore) {
    const answer = await actOnPlayer(player, "remove-player-messages", { room }, ({ removed }) => {
      deleted += removed.length;
      return `Messages deleted: ${deleted}.`;
    });
    isMore = answer?.removed.length === state.removalLimit;
  }
}

const removedText = ({ removed }) =>
  removed
    .map(({ name, text }) => `<br><small class="note said">${esc(name ?? "Unnamed")}: ${esc(text)}</small>`)
    .join("");

function renderAudit(view) {
  $("#audit").innerHTML = view.actions.length
    ? view.actions
        .map(
          (action) =>
            `<tr><td>${when(action.at)}</td><td>${esc(action.email)}</td><td>${esc(action.environment)}</td><td>${esc(
              action.action,
            )}${removedText(action)}</td><td><span class="state ${action.state === "done" && action.status < 400 ? "done" : action.state === "sent" ? "running" : "attention"}">${
              action.state === "done" ? action.status : action.state
            }</span></td></tr>`,
        )
        .join("")
    : `<tr><td class="quiet-cell" colspan="5">Nothing logged yet.</td></tr>`;
}

async function load(chosenRoom = state.room) {
  const environment = state.environment;
  $("#title").textContent = SCREENS[state.screen];
  $("#env-badge").textContent = environment === "production" ? "Prod" : "Dev";
  $("#env-badge").classList.toggle("production", environment === "production");
  $("#prod-banner").hidden = environment !== "production" || state.screen === "audit";
  const room = state.screen === "chat" && chosenRoom ? `?room=${encodeURIComponent(chosenRoom)}` : "";
  const { ok, status, data } = await api("GET", `/api/${state.screen}${room}`);
  $("#denied").hidden = ok;
  $("#denied").textContent =
    status === 403 ? `Access refused: ${data.error ?? status}` : `Could not load: ${data.error ?? status}`;
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = !ok || panel.dataset.panel !== state.screen;
  });
  if (!ok) return;
  if (state.screen === "games") renderGames(data);
  if (state.screen === "deploys") renderDeploys(data);
  if (state.screen === "chat") renderChat(data);
  if (state.screen === "audit") renderAudit(data);
}

function openAction({ title, fields = [], method, route, target, body, note }) {
  $("#action-title").textContent = title;
  $("#action-error").hidden = true;
  $("#action-form").innerHTML =
    fields
      .map(([label, name, value]) => `<label>${label}<input name="${name}" value="${esc(value)}"></label>`)
      .join("") + (note ? `<p class="note">${note}</p>` : "");
  const values = () => Object.fromEntries(new FormData($("#action-form")));
  const preview = () => {
    const payload = body?.(values());
    $("#action-call").textContent = `${method} ${target}${payload ? `\n${JSON.stringify(payload, null, 2)}` : ""}`;
  };
  $("#action-form").oninput = preview;
  preview();
  $("#action-send").onclick = async () => {
    const { ok, status, data } = await api(method, `/api/actions/${route}`, body?.(values()));
    if (!ok) {
      $("#action-error").textContent = data.error ?? `Refused (${status})`;
      $("#action-error").hidden = false;
      return;
    }
    $("#action-dialog").close();
    load();
  };
  $("#action-dialog").showModal();
}

const NEW_GAME = {
  frontier: () => setPhase("frontier"),
};

const setPhase = (phase) => {
  const current = state.phases.find((entry) => entry.phase === phase);
  openAction({
    title: `Set the ${phase} phase`,
    fields: [
      ["Season number", "season", current?.season ?? ""],
      ["Starts (UTC, whole second)", "startsAt", current?.startsAt ?? ""],
      ["Ends (UTC, whole second)", "endsAt", current?.endsAt ?? ""],
    ],
    method: "PUT",
    route: `calendar/${phase}`,
    target: `${state.origin}/api/factory/calendar/${phase}`,
    body: (v) => ({ season: Number(v.season), startsAt: v.startsAt, endsAt: v.endsAt }),
  });
};

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.screen) {
    state.screen = button.dataset.screen;
    document
      .querySelectorAll("[data-screen]")
      .forEach((place) => place.setAttribute("aria-current", place === button ? "page" : "false"));
    load();
  }
  if (button.dataset.env && button.dataset.env !== state.environment && state.other) location.assign(state.other.url);
  if (button.dataset.close !== undefined) button.closest("dialog").close();
  if (button.id === "new-game") $("#kind-dialog").showModal();
  if (button.dataset.kind) {
    $("#kind-dialog").close();
    NEW_GAME[button.dataset.kind]();
  }
  if (button.dataset.phase) setPhase(button.dataset.phase);
  if (button.dataset.refund)
    openAction({
      title: `Refund ${button.dataset.refund}`,
      method: "POST",
      route: `slots/${button.dataset.refund}/refund`,
      target: `${state.origin}/api/slots/${button.dataset.refund}/refund`,
      note: "Turns on ledger refunds for every registered player.",
    });
  if (button.dataset.message) {
    const { room } = state;
    openAction({
      title: "Delete this message",
      method: "POST",
      route: "chat/remove-message",
      target: "chat",
      body: () => ({ room, id: button.dataset.message }),
      note: `“${esc(button.closest("tr").querySelector(".said").textContent)}” goes from every player's chat.`,
    });
  }
  if (button.dataset.lift)
    openAction({
      title: `Let ${button.dataset.name} write again`,
      method: "POST",
      route: "chat/lift-timeout",
      target: "chat",
      body: () => ({ realmsId: button.dataset.lift }),
    });
  if (button.dataset.player) openPlayer(button.dataset.player, button.dataset.name);
  if (button.id === "player-remove") removePlayerMessages(state.player);
  if (button.id === "player-time-out") timePlayerOut(state.player);
  if (button.dataset.run) {
    const [kind, environment, name, verb] = button.dataset.run.split("/");
    openAction({
      title: `${verb === "continue" ? "Continue" : "Delete"} ${name}`,
      method: "POST",
      route: `${kind}/${environment}/${name}/${verb}`,
      target: `${state.origin}/api/factory/${kind}/${environment}/${name}/actions/${verb}`,
      note: verb === "delete" ? "Only a run that is not active and not a calendar season can be deleted." : undefined,
    });
  }
});

$("#chat-room").addEventListener("change", (event) => {
  $("#chat-messages").innerHTML = `<tr><td class="quiet-cell">Loading…</td></tr>`;
  load(event.target.value);
});

(async () => {
  const { ok, data } = await api("GET", "/api/session");
  $("#who").textContent = ok ? data.email : "Not signed in";
  if (ok) Object.assign(state, { environment: data.environment, other: data.other });
  document
    .querySelectorAll("[data-env]")
    .forEach((env) => env.setAttribute("aria-pressed", String(env.dataset.env === state.environment)));
  load();
})();
