#!/bin/bash
set -euo pipefail

bsw_path=""
kms="${1:?KmsOn or KmsOff is required}"

mkdir -p dist
echo "Mock OTA, kms=${kms}, bsw=${bsw_path}" > dist/ota_package.txt
