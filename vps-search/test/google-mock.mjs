const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith("https://places.googleapis.com/")) return realFetch(input, options);
  const { textQuery } = JSON.parse(options.body);
  if (textQuery.includes("encanadores")) return Response.json({ error: "unavailable" }, { status: 503 });
  if (textQuery.includes("empresas de eletricistas")) {
    return Response.json({ places: [{
      id: "place-electrician-1",
      displayName: { text: "Eletricista de Teste" },
      formattedAddress: "Rua de Teste, Campinas - SP",
    }] });
  }
  return Response.json({ places: [] });
};
