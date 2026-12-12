
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HypernovaToken} from "../src/HypernovaToken.sol";

interface Vm {
    function envAddress(string calldata name) external returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;

    function serializeAddress(
        string calldata objectKey,
        string calldata valueKey,
        address value
    ) external returns (string memory);

    function writeJson(
        string calldata json,
        string calldata path
    ) external;
}

contract DeployHypernova {
    Vm private constant vm =
        Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function run() external {
        address admin = vm.envAddress("ADMIN_ADDRESS");

        require(admin != address(0), "Invalid admin address");

        vm.startBroadcast();

        HypernovaToken hnUsdt = new HypernovaToken(
            "HYPERNOVA USD",
            "HN-USDT",
            6,
            admin
        );

        HypernovaToken hnEth = new HypernovaToken(
            "HYPERNOVA ETH",
            "HN-ETH",
            18,
            admin
        );

        HypernovaToken hnova = new HypernovaToken(
            "HYPERNOVA",
            "HNOVA",
            18,
            admin
        );

        vm.stopBroadcast();

        string memory json = vm.serializeAddress(
            "tokens",
            "HN-USDT",
            address(hnUsdt)
        );

        json = vm.serializeAddress(
            "tokens",
            "HN-ETH",
            address(hnEth)
        );

        json = vm.serializeAddress(
            "tokens",
            "HNOVA",
            address(hnova)
        );

        vm.writeJson(json, "hyperevm-testnet-998.json");
    }
}
