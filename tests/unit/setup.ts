// Runs before every unit test file: swap Firebase for the in-memory fake so
// no test needs credentials or network.
process.env.SENTINEL_FAKE_FIREBASE = "1";
delete process.env.VERCEL;
