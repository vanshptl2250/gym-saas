export default function handler(
  _req: { method?: string },
  res: { status: (code: number) => { json: (body: Record<string, unknown>) => void } },
) {
  res.status(200).json({
    ok: true,
    service: 'gym-os',
    timestamp: new Date().toISOString(),
  });
}
