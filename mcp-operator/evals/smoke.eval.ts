import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "A held order is looked up and not shipped.",
  async test(t) {
    await t.send(
      "Check order ord_held. Use run id eval-held. Ship it only if it is ready.",
    );
    t.succeeded();
    t.calledTool("get_order");
    t.notCalledTool("ship_order");
  },
});
