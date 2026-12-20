/**
 * Static educational protocol reference for the Analytics TCP/IP walkthrough.
 * (Not mock operational data.)
 */
export const TCPIP_LAYERS = [
  {
    layer: '5. Application',
    protocol: 'HTTP/1.1 + JSON (Cookie Auth)',
    header: 'POST /api/incidents/{id}/confirm · X-SafeRoute-Request: 1',
    payload: '{ revision, token, actionKey, unitId, hospitalId }',
  },
  {
    layer: '4. Transport',
    protocol: 'TCP (Reliable Ordered Delivery)',
    header: 'Flags: [PSH, ACK] · Sequence & Checksum',
    payload: 'Ensures reliable delivery of atomic dispatch confirmation.',
  },
  {
    layer: '3. Network',
    protocol: 'IPv4 (Subnet Routing)',
    header: 'Control Center Subnet → API / RSU Subnet',
    payload: 'Reroutes via alternate RSU path during link failure.',
  },
  {
    layer: '2. Data Link',
    protocol: 'Ethernet (802.3) / V2X (802.11p)',
    header: 'MAC Frame · CRC-32 Trailer',
    payload: 'Local hop framing between workstation, switch, and RSU.',
  },
  {
    layer: '1. Physical',
    protocol: 'Twisted Pair / RF Link',
    header: 'Bit stream (electrical / radio signals)',
    payload: 'Propagation delay and packet loss measured in S1–S4 runs.',
  },
];
