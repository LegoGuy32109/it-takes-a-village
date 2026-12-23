import { createConnectHandler } from "../../src/server/connect.ts";
import { openXirsys } from "../../src/server/xirsys.ts";

export default { fetch: createConnectHandler(openXirsys()) };
