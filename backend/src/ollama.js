export async function askOllama(prompt, products) {
  const baseUrl =
    process.env.OLLAMA_BASE_URL ||
    "http://127.0.0.1:11434";

  const model =
    process.env.OLLAMA_MODEL || "llama3.2:3b";

  const catalog = products.map(p => ({
    id: p.id,
    name: p.name,
    category: p.category,
    price: p.price,
    stock: p.stock
  }));

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(90000),
    body: JSON.stringify({
      model,
      stream: false,
      format: "json",
      messages: [
        {
          role: "system",
          content: `You are PCForge's AI hardware assistant.
          Answer computer hardware questions.
          Recommend only products from the provided catalog.
          All prices are in Philippine pesos.
          Respect the customer's budget.
          Recommend at most three products.
          Never invent products or prices.
          Return JSON containing an answer string
          and a productIds array.`
        },
        {
          role: "user",
          content: JSON.stringify({
            question: prompt,
            catalog
          })
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`Ollama error: ${response.status}`);
  }

  const data = await response.json();
  const result = JSON.parse(data.message.content);

  return {
    answer: String(result.answer || ""),
    productIds: Array.isArray(result.productIds)
      ? result.productIds.slice(0, 3)
      : []
  };
}