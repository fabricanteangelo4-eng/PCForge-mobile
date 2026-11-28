export async function api(
  path,
  {
    method = 'GET',
    body,
    signal,
    fullResponse = false
  } = {}
) {
  const token = sessionStorage.getItem('token');

  const base =
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:3000/api/v1';

  const r = await fetch(
    base.replace(/\/$/, '') + path,
    {
      method,
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token
          ? { Authorization: 'Bearer ' + token }
          : {})
      },
      ...(body !== undefined
        ? { body: JSON.stringify(body) }
        : {})
    }
  );

  const result = await r.json();

  if (!r.ok || !result.success) {
    throw new Error(
      result.error?.message || 'Request failed'
    );
  }

  return fullResponse ? result : result.data;
}