import 'dotenv/config';

export const getPort = (defaultPort: number): number => parseInt(process.env.PORT || String(defaultPort), 10);
