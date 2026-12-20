const User = require('../models/User');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const { readAddress } = require('../utils/address');

const MAX_ADDRESSES = 5;

// Exactly one default whenever any address exists.
function normaliseDefault(user, preferredId) {
  if (!user.addresses.length) return;
  const preferred = preferredId && user.addresses.id(preferredId);
  const current = preferred || user.addresses.find((a) => a.isDefault) || user.addresses[0];
  user.addresses.forEach((a) => {
    a.isDefault = a._id.equals(current._id);
  });
}

const listAddresses = async (req, res) => {
  res.json(req.user.addresses);
};

const addAddress = async (req, res) => {
  const user = req.user;
  if (user.addresses.length >= MAX_ADDRESSES) {
    throw new AppError(400, `You can save up to ${MAX_ADDRESSES} addresses`);
  }
  user.addresses.push(readAddress(req.body));
  const added = user.addresses[user.addresses.length - 1];
  normaliseDefault(user, req.body.isDefault === true ? added._id : undefined);
  await user.save();
  res.status(201).json(user.addresses);
};

const updateAddress = async (req, res) => {
  const user = req.user;
  const address = user.addresses.id(v.objectId(req.params.id, 'address id'));
  if (!address) throw new AppError(404, 'Address not found');
  Object.assign(address, readAddress(req.body));
  normaliseDefault(user, req.body.isDefault === true ? address._id : undefined);
  await user.save();
  res.json(user.addresses);
};

const deleteAddress = async (req, res) => {
  const user = req.user;
  const address = user.addresses.id(v.objectId(req.params.id, 'address id'));
  if (!address) throw new AppError(404, 'Address not found');
  address.deleteOne();
  normaliseDefault(user);
  await user.save();
  res.json(user.addresses);
};

// Make one saved address the default without resending its fields.
const setDefaultAddress = async (req, res) => {
  const user = req.user;
  const address = user.addresses.id(v.objectId(req.params.id, 'address id'));
  if (!address) throw new AppError(404, 'Address not found');
  normaliseDefault(user, address._id);
  await user.save();
  res.json(user.addresses);
};

module.exports = { listAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress };
