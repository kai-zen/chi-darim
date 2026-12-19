import { POST } from "../src/app/api/polls/[id]/close/route";
import { database } from "../src/lib/server/db";

if (!process.send) throw new Error("Run from polls.test.ts");
const [id, actor, option] = process.argv.slice(2);
database();
process.once("message", async () => {
  const request = new Request("http://localhost/api/polls/" + id + "/close", {
    method: "POST", headers: { "X-Actor-Id": actor },
    body: JSON.stringify({ winningOptionId: Number(option) }),
  });
  const result = await POST(request, { params: Promise.resolve({ id }) });
  database().close();
  process.send!(result.status);
  process.disconnect();
});
process.send("ready");
