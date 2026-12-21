// Supabase/PostgREST limits the number of rows in one response. Use a stable
// ordering (including the unique id) and page until an empty result.
export async function fetchAll(makeQuery, pageSize = 500) {
  const rows = [];
  for (let from = 0; ;) {
    const { data, error } = await makeQuery().range(from, from + pageSize - 1);
    if (error) throw error;
    if (!Array.isArray(data))
      throw new Error("Resposta inválida ao consultar dados.");
    if (!data.length) return rows;
    rows.push(...data);
    from += data.length;
  }
}
