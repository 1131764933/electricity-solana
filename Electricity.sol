// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract ElectricPowerToken {
    uint256 public constant POWER_TOKEN_ID = 1;
    uint256 public constant PRICE_PER_KWH = 0.01 ether;

    struct PowerVoucher {
        address issuer;
        bool isSold;
        bytes32 txHash;
    }

    mapping(address => PowerVoucher) public voucherMap;
    address[] public allVouchers;

    event VoucherIssued(address indexed voucherAddress, address issuer, bytes32 txHash);
    event VoucherPurchased(address indexed voucherAddress, address buyer, address seller);

    function issueVoucher() external returns (address voucherAddress) {
        voucherAddress = address(uint160(uint256(keccak256(abi.encode(msg.sender, block.timestamp, block.prevrandao)))));
        voucherMap[voucherAddress] = PowerVoucher({
            issuer: msg.sender,
            isSold: false,
            txHash: blockhash(block.number - 1)
        });
        allVouchers.push(voucherAddress);
        emit VoucherIssued(voucherAddress, msg.sender, blockhash(block.number - 1));
        return voucherAddress;
    }

    function buyVoucher(address voucherAddress) external payable {
        PowerVoucher storage voucher = voucherMap[voucherAddress];
        require(voucher.issuer != address(0), "ElectricPowerToken: Voucher not exist");
        require(!voucher.isSold, "ElectricPowerToken: Voucher already sold");
        require(msg.value == PRICE_PER_KWH, "ElectricPowerToken: Must pay 0.01 SOL");
        require(msg.sender != voucher.issuer, "ElectricPowerToken: Cannot buy your own voucher");

        (bool success, ) = payable(voucher.issuer).call{value: msg.value}("");
        require(success, "ElectricPowerToken: Transfer SOL to issuer failed");

        voucher.isSold = true;
        emit VoucherPurchased(voucherAddress, msg.sender, voucher.issuer);
    }

    function checkVoucherStatus(address voucherAddress) external view returns (bool) {
        return voucherMap[voucherAddress].isSold;
    }
}