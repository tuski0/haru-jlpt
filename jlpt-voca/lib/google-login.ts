// The SDK can produce an authorization URL even when Google isn't configured.
// Read only the project's public provider flags; do not send a user's session.
export async function googleEnabled(project: string, publishableKey: string, request = fetch) {
  const response = await request(new URL('/auth/v1/settings', project), {
    headers: { apikey: publishableKey }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Provider settings unavailable');
  return (await response.json())?.external?.google === true;
}
