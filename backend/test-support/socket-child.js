// Second "ECS task" for the socket scaling test: a separate process running the real socket server.
import mongoose from "mongoose";

await mongoose.connect(process.env.MONGO_URI);
const { server } = await import("../src/lib/socket.js");

server.listen(Number(process.argv[2]), () => console.log("CHILD_READY"));
process.on("SIGTERM", () => process.exit(0));
