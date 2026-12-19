import { POST } from "../src/app/api/shopping/[id]/buy/route";
import { database } from "../src/lib/server/db";

if (!process.send) throw new Error("Run from shopping.test.ts");
const [id, actor] = process.argv.slice(2);
database();
process.once("message", async () => {
  const request = new Request("http://localhost/api/shopping/" + id + "/buy", {
    method: "POST", headers: { "X-Actor-Id": actor },
  });
  const result = await POST(request, { params: Promise.resolve({ id }) });
  database().close();
  process.send!(result.status);
  process.disconnect();
});
process.send("ready");
