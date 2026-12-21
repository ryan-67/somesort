const expected = process.argv[2];
const labels = {
  linux: "Linux",
  win32: "Windows",
  darwin: "macOS",
};

if (!expected || !labels[expected]) {
  console.error("Name the platform this package command needs: linux, win32, or darwin.");
  process.exit(1);
}

if (process.platform !== expected) {
  console.error(
    `This package command needs ${labels[expected]}. This machine is ${labels[process.platform] || process.platform}.`,
  );
  process.exit(1);
}
