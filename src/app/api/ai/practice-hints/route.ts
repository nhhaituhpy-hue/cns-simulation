// A stale tab must not enqueue work or expose an archived answer.
function retired() {
  return Response.json(
    { code: 'AI_PRACTICE_HINTS_RETIRED', error: 'Tra cứu bằng AI đã ngừng hoạt động.' },
    { status: 410, headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export { retired as GET, retired as POST };
