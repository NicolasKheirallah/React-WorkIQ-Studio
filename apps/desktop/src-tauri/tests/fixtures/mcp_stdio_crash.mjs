// Writes a diagnostic line on stderr and exits so tests can verify error context.
process.stderr.write('fixture crash: synthetic startup failure\n');
setTimeout(() => process.exit(1), 80);
