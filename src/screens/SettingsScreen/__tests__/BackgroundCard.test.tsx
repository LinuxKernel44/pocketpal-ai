import React from 'react';

jest.mock('../../../specs/NativeKeepAlive', () => ({
  __esModule: true,
  default: {
    getStatus: jest.fn(),
  },
}));
jest.mock('../../../services/keepAlive/permissions', () => ({
  requestBatteryManually: jest.fn().mockResolvedValue(undefined),
  requestNotificationsManually: jest.fn().mockResolvedValue(undefined),
}));

import {fireEvent, render, waitFor} from '../../../../jest/test-utils';
import NativeKeepAlive from '../../../specs/NativeKeepAlive';
import {
  requestBatteryManually,
  requestNotificationsManually,
} from '../../../services/keepAlive/permissions';
import {BackgroundCard} from '../BackgroundCard';

describe('BackgroundCard', () => {
  it('shows each permission and requests it from its button', async () => {
    (NativeKeepAlive!.getStatus as jest.Mock).mockResolvedValue({
      notificationsEnabled: false,
      batteryUnrestricted: true,
    });
    const {getByTestId, getByText} = render(<BackgroundCard />);

    await waitFor(() => getByTestId('background-card'));
    expect(getByTestId('notification-permission-button')).toHaveTextContent(
      'Allow',
    );
    expect(getByTestId('battery-exemption-button')).toHaveTextContent('Manage');
    expect(getByText('PocketPal is exempt.')).toBeTruthy();

    fireEvent.press(getByTestId('notification-permission-button'));
    fireEvent.press(getByTestId('battery-exemption-button'));

    expect(requestNotificationsManually).toHaveBeenCalled();
    expect(requestBatteryManually).toHaveBeenCalled();
    await waitFor(() =>
      expect(NativeKeepAlive!.getStatus).toHaveBeenCalledTimes(3),
    );
  });
});
