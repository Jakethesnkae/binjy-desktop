// The app tells this page what to say after the ?, and this page answers by going to a mizly: address.
const say = new URLSearchParams(location.search), $ = s => document.querySelector(s), lost = say.get("lost"), input = $("input")
$("h1").textContent = lost ? "Can't reach " + say.get("server") : "Where is your Mizly?"
$("#about").textContent = lost ?? `Press Connect for ${say.get("usual")}, or type another address.`
$("form").hidden = !!lost; $("#lost").hidden = !lost
$("#note").textContent = say.get("note") ?? ""
input.placeholder = say.get("usual"); input.value = say.get("typed") ?? ""
$("form").onsubmit = e => { e.preventDefault(); $("form button").disabled = true; $("#note").textContent = "Looking for it…"; location.href = "mizly:open?" + encodeURIComponent(input.value.trim()) }
$("#again").onclick = () => { location.href = "mizly:again" }
$("#change").onclick = () => { location.href = "mizly:ask" };
(lost ? $("#again") : input).focus()
