// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MiniMultiSig {
    event Deposit(address indexed sender, uint256 amount);
    event Submit(uint256 indexed txId, address indexed to, uint256 value, bytes data);
    event Confirm(address indexed owner, uint256 indexed txId);
    event Revoke(address indexed owner, uint256 indexed txId);
    event Execute(uint256 indexed txId, bool success);

    address[] public owners;
    mapping(address => bool) public isOwner;
    uint256 public immutable threshold;

    struct Tx {
        address to;
        uint256 value;
        bytes data;
        bool executed;
        uint256 numConfirmations;
    }
    Tx[] public txs;
    mapping(uint256 => mapping(address => bool)) public approved;

    modifier onlyOwner() {
        require(isOwner[msg.sender], "not owner");
        _;
    }
    modifier txExists(uint256 txId) {
        require(txId < txs.length, "tx !exists");
        _;
    }
    modifier notExecuted(uint256 txId) {
        require(!txs[txId].executed, "executed");
        _;
    }
    modifier notConfirmed(uint256 txId) {
        require(!approved[txId][msg.sender], "confirmed");
        _;
    }

    constructor(address[] memory _owners, uint256 _threshold) {
        require(_owners.length > 0, "owners req");
        require(_threshold > 0 && _threshold <= _owners.length, "bad threshold");
        for (uint256 i = 0; i < _owners.length; i++) {
            address o = _owners[i];
            require(o != address(0), "zero");
            require(!isOwner[o], "dup");
            isOwner[o] = true;
            owners.push(o);
        }
        threshold = _threshold;
    }

    receive() external payable { emit Deposit(msg.sender, msg.value); }

    function submit(address to, uint256 value, bytes calldata data)
        external onlyOwner
        returns (uint256 txId)
    {
        txId = txs.length;
        txs.push(Tx({to: to, value: value, data: data, executed: false, numConfirmations: 0}));
        emit Submit(txId, to, value, data);
    }

    function confirm(uint256 txId)
        external onlyOwner txExists(txId) notExecuted(txId) notConfirmed(txId)
    {
        approved[txId][msg.sender] = true;
        txs[txId].numConfirmations++;
        emit Confirm(msg.sender, txId);
    }

    function revoke(uint256 txId)
        external onlyOwner txExists(txId) notExecuted(txId)
    {
        require(approved[txId][msg.sender], "not confirmed");
        approved[txId][msg.sender] = false;
        txs[txId].numConfirmations--;
        emit Revoke(msg.sender, txId);
    }

    function execute(uint256 txId)
        external onlyOwner txExists(txId) notExecuted(txId)
    {
        Tx storage t = txs[txId];
        require(t.numConfirmations >= threshold, "need confs");
        t.executed = true;
        (bool ok, ) = t.to.call{value: t.value}(t.data);
        emit Execute(txId, ok);
        require(ok, "exec failed");
    }

    function getOwners() external view returns (address[] memory) { return owners; }
    function getTransactionCount() external view returns (uint256) { return txs.length; }
    function getTransaction(uint256 txId) external view returns (Tx memory) { return txs[txId]; }
}
