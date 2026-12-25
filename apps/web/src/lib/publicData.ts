/** The public data: fetched from the site, or read from inside the page in the offline copy. */
let carried: Readonly<Record<string, unknown>> | null | undefined;

function carriedData() {
  if (carried === undefined) {
    const element = document.getElementById('offline-data');
    carried = element ? (JSON.parse(element.textContent ?? '') as Record<string, unknown>) : null;
  }
  return carried;
}

export async function requestData(url: string, init?: RequestInit): Promise<Response> {
  const data = carriedData();
  if (!data) return fetch(url, init);
  const name = url.slice(url.lastIndexOf('/') + 1);
  return name in data ? new Response(JSON.stringify(data[name])) : new Response(null, { status: 404 });
}
