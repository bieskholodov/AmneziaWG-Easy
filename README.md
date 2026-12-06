# AmneziaWG-Easy

A web interface for managing a WireGuard VPN server, with experimental AmneziaWG support.

<p align="center">
  <img src="./assets/screenshot.png" width="802" alt="AmneziaWG-Easy web interface" />
</p>

## Features

- Create, edit, enable, disable, and remove VPN clients.
- Download client configurations or display QR codes.
- Configure AmneziaWG obfuscation settings.
- View client connection status and traffic statistics.
- Search, filter, sort, and manage clients in bulk.
- Monitor server status, LAN and public IP addresses, domain, and UDP port. In Home Assistant, the LAN address is read from Supervisor when access is available.

## Installation and documentation

See the [documentation](./docs) for installation and configuration instructions.

## Development

Requirements: Docker, Node.js LTS, and pnpm (via Corepack).

```sh
pnpm dev
```

## License

Licensed under [AGPL-3.0-only](./LICENSE).

This project is not affiliated with or endorsed by the WireGuard project or its trademark holders. AmneziaWG support is not an official WireGuard feature.
